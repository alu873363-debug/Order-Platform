import {
  AppSettings,
  CartItem,
  DistributionDatabase,
  Order,
  OrderItem,
  OrderSubmitResult,
  Product,
  Salesperson,
  SessionUser,
  Shop,
  StockTransaction,
} from '../types';
import { ParsedProductRow } from '../utils/excel';
import { supabase } from '../lib/supabase';

const MAX_RECENT_ORDERS_ADMIN = 300;
const MAX_RECENT_ORDERS_SP = 100;
const MAX_RECENT_TX_ADMIN = 300;

interface ProfileRow {
  id: string;
  code: string;
  name: string;
  role: 'admin' | 'salesperson';
  status: 'Active' | 'Inactive';
  email: string;
}

interface ProductRow {
  id: string;
  category: string;
  name: string;
  unit: string;
  price: number | string;
  stock: number | string;
  status: 'Active' | 'Inactive';
}

interface ShopRow {
  id: string;
  name: string;
  area: string;
  phone: string;
  added_by: string;
  created_at: string;
}

interface OrderItemRow {
  product_id: string;
  name: string;
  unit: string;
  qty: number | string;
  price: number | string;
  item_total: number | string;
}

interface OrderRow {
  order_id: string;
  date_time: string;
  salesperson_id: string;
  salesperson_name: string;
  shop_name: string;
  grand_total: number | string;
  status: 'CONFIRMED' | 'CANCELLED';
  notes: string;
  edited_at?: string | null;
  order_items?: OrderItemRow[];
}

interface StockTxRow {
  tx_id: string;
  date_time: string;
  product_id: string;
  product_name: string;
  type: StockTransaction['type'];
  qty_change: number | string;
  stock_after: number | string;
  ref_id: string;
  actor: string;
  note: string;
}

interface SettingsRow {
  company_name: string;
  currency: string;
  low_stock_threshold: number | string;
}

function fmtDate(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function requireClient() {
  if (!supabase) {
    throw new Error('Service is temporarily unavailable.');
  }
  return supabase;
}

const SAFE_ERROR_PATTERNS = [
  /insufficient stock/i,
  /out of stock/i,
  /is required/i,
  /not found/i,
  /already saved/i,
  /already cancelled/i,
  /cannot be (negative|zero)/i,
  /cannot edit/i,
  /is inactive/i,
  /access (required|disabled)/i,
  /add at least one/i,
  /must contain at least one/i,
  /only admin can/i,
  /no product rows/i,
  /replace import requires/i,
  /invalid/i,
  /too long/i,
  /limit exceeded/i,
];

function toSafeErrorMessage(err: unknown, fallback: string): string {
  const raw =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message?: unknown }).message || '')
        : '';
  const cleaned = raw.trim();
  if (!cleaned) return fallback;
  // Never pass internal Postgres/PostgREST/stack messages to the browser
  if (
    /relation|column|constraint|syntax|schema|pg_|pgrst|jwt|token|policy|permission denied|violates|duplicate key|foreign key|stack|fetch failed/i.test(
      cleaned
    )
  ) {
    return fallback;
  }
  if (SAFE_ERROR_PATTERNS.some((re) => re.test(cleaned)) && cleaned.length <= 220) {
    return cleaned;
  }
  return fallback;
}

function mapProduct(r: ProductRow): Product {
  return {
    id: r.id,
    category: r.category,
    name: r.name,
    unit: r.unit,
    price: Number(r.price) || 0,
    stock: Number(r.stock) || 0,
    status: r.status,
  };
}

function mapShop(r: ShopRow): Shop {
  return {
    id: r.id,
    name: r.name,
    area: r.area || '',
    phone: r.phone || '',
    addedBy: r.added_by || '',
    createdAt: fmtDate(r.created_at),
  };
}

function mapOrder(r: OrderRow): Order {
  const items: OrderItem[] = (r.order_items || []).map((it) => ({
    productId: it.product_id,
    name: it.name,
    unit: it.unit,
    qty: Number(it.qty) || 0,
    price: Number(it.price) || 0,
    itemTotal: Number(it.item_total) || 0,
  }));
  return {
    orderId: r.order_id,
    dateTime: fmtDate(r.date_time),
    salespersonId: r.salesperson_id,
    salespersonName: r.salesperson_name,
    shopName: r.shop_name,
    grandTotal: Number(r.grand_total) || 0,
    status: r.status,
    notes: r.notes || '',
    items,
    editedAt: r.edited_at ? fmtDate(r.edited_at) : undefined,
  };
}

function mapTx(r: StockTxRow): StockTransaction {
  return {
    txId: r.tx_id,
    dateTime: fmtDate(r.date_time),
    productId: r.product_id,
    productName: r.product_name,
    type: r.type,
    qtyChange: Number(r.qty_change) || 0,
    stockAfter: Number(r.stock_after) || 0,
    refId: r.ref_id || '',
    actor: r.actor || '',
    note: r.note || '',
  };
}

function mapProfileToSalesperson(p: ProfileRow): Salesperson {
  return {
    id: p.code,
    name: p.name,
    pin: '',
    status: p.status,
    email: p.email,
    authId: p.id,
  };
}

let cachedRev = 1;
let lastDirectFetchAt = 0;
let lastSnapshot: DistributionDatabase | null = null;
let lastSnapshotScopeKey = '';

const nextRev = () => {
  cachedRev += 1;
  return cachedRev;
};

function scopeKeyOf(scope?: SessionUser | null): string {
  return scope ? `${scope.role}:${scope.id}` : 'public';
}

function recordSnapshot(scope: SessionUser | null | undefined, db: DistributionDatabase): DistributionDatabase {
  lastSnapshot = db;
  lastSnapshotScopeKey = scopeKeyOf(scope);
  lastDirectFetchAt = Date.now();
  return db;
}

function assertNoError(err: { message?: string } | null | undefined, fallback: string) {
  if (err) {
    throw new Error(toSafeErrorMessage(err, fallback));
  }
}

export async function sbGetActiveSession(): Promise<SessionUser | null> {
  const client = requireClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.user) return null;

  const { data: profile, error: profErr } = await client
    .from('profiles')
    .select('id, code, name, role, status, email')
    .eq('id', data.session.user.id)
    .maybeSingle();

  if (profErr || !profile || profile.status !== 'Active') {
    await client.auth.signOut();
    return null;
  }

  return {
    role: profile.role as 'admin' | 'salesperson',
    id: profile.code,
    name: profile.name,
  };
}

export async function sbSignOut(): Promise<void> {
  lastSnapshot = null;
  lastSnapshotScopeKey = '';
  const client = requireClient();
  try {
    await client.auth.signOut();
  } catch {
    // Allow local sign-out to complete even if device is offline
  }
}

export function sbOnAuthStateChange(onSignedOut: () => void): () => void {
  const client = supabase;
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      onSignedOut();
    }
  });
  return () => data.subscription.unsubscribe();
}

export async function sbAuthenticate(
  role: 'admin' | 'salesperson',
  identifier: string,
  pinOrPassword: string,
  emailOverride?: string
): Promise<{ success: boolean; user?: SessionUser; message?: string }> {
  const client = requireClient();
  const secret = String(pinOrPassword || '').trim();
  if (!secret) {
    return {
      success: false,
      message: role === 'admin' ? 'Please enter your Admin password.' : 'Please enter your PIN.',
    };
  }

  let email = String(emailOverride || '').trim().toLowerCase();

  if (role === 'salesperson') {
    if (!identifier) {
      return { success: false, message: 'Please select a salesperson.' };
    }
    if (!email) {
      const { data: options } = await client.rpc('get_login_options');
      const match = (options as { code: string; name: string; email: string }[] | null)?.find(
        (o) => o.code === identifier
      );
      email = match?.email?.toLowerCase() || `${identifier.toLowerCase()}@almas.app`;
    }
  } else if (!email) {
    email = 'admin@almas.app';
  }

  const { data, error } = await client.auth.signInWithPassword({
    email,
    password: secret,
  });

  if (error || !data.user) {
    return {
      success: false,
      message:
        role === 'admin'
          ? 'Invalid Admin email or password.'
          : 'Invalid PIN or account not enabled.',
    };
  }

  const { data: profile, error: profErr } = await client
    .from('profiles')
    .select('id, code, name, role, status, email')
    .eq('id', data.user.id)
    .maybeSingle();

  if (profErr || !profile) {
    await client.auth.signOut();
    return { success: false, message: 'Account profile is missing. Contact Administrator.' };
  }

  if (profile.status !== 'Active') {
    await client.auth.signOut();
    return { success: false, message: 'Your access has been disabled by Administrator.' };
  }

  if (profile.role !== role) {
    await client.auth.signOut();
    return {
      success: false,
      message:
        role === 'admin'
          ? 'This account does not have Administrator access.'
          : 'Please switch to the Administrator tab to sign in.',
    };
  }

  return {
    success: true,
    user: {
      role: profile.role,
      id: profile.code,
      name: profile.name,
    },
  };
}

export async function sbFetchDatabase(scope?: SessionUser | null): Promise<DistributionDatabase> {
  const client = requireClient();

  if (!scope) {
    const [loginOptsRes, brandingRes] = await Promise.all([
      client.rpc('get_login_options'),
      client.rpc('get_public_branding'),
    ]);

    assertNoError(loginOptsRes.error, 'Could not load sign-in options.');
    assertNoError(brandingRes.error, 'Could not load workspace details.');

    const salespersons: Salesperson[] = (
      (loginOptsRes.data as { code: string; name: string; email?: string }[] | null) || []
    ).map((r) => ({
      id: r.code,
      name: r.name,
      pin: '',
      status: 'Active',
      email: r.email,
    }));

    const brand = (brandingRes.data as { company_name: string; currency: string }[] | null)?.[0];

    return recordSnapshot(scope, {
      products: [],
      salespersons,
      shops: [],
      orders: [],
      stockTransactions: [],
      settings: {
        companyName: brand?.company_name || 'ALMAS',
        currency: brand?.currency || 'AED',
        adminPin: '',
        lowStockThreshold: 15,
      },
      revision: nextRev(),
      lastUpdated: fmtDate(new Date().toISOString()),
      totalOrderCount: 0,
      totalTxCount: 0,
    });
  }

  if (scope.role === 'salesperson') {
    const [productsRes, shopsRes, ordersRes, settingsRes, meRes] = await Promise.all([
      client
        .from('products')
        .select('id, category, name, unit, price, stock, status')
        .eq('status', 'Active')
        .order('category', { ascending: true })
        .order('name', { ascending: true }),
      client
        .from('shops')
        .select('id, name, area, phone, added_by, created_at')
        .order('name', { ascending: true }),
      client
        .from('orders')
        .select(
          'order_id, date_time, salesperson_id, salesperson_name, shop_name, grand_total, status, notes, edited_at, order_items(product_id, name, unit, qty, price, item_total)'
        )
        .order('date_time', { ascending: false })
        .limit(MAX_RECENT_ORDERS_SP),
      client
        .from('app_settings')
        .select('company_name, currency, low_stock_threshold')
        .eq('id', 1)
        .maybeSingle(),
      client
        .from('profiles')
        .select('id, code, name, role, status, email')
        .eq('code', scope.id)
        .maybeSingle(),
    ]);

    assertNoError(productsRes.error, 'Could not load products.');
    assertNoError(shopsRes.error, 'Could not load shops.');
    assertNoError(ordersRes.error, 'Could not load orders.');
    assertNoError(settingsRes.error, 'Could not load settings.');
    assertNoError(meRes.error, 'Could not verify profile.');

    const settingsRow = settingsRes.data as SettingsRow | null;
    const me = meRes.data as ProfileRow | null;

    return recordSnapshot(scope, {
      products: ((productsRes.data as ProductRow[] | null) || []).map(mapProduct),
      salespersons: me ? [mapProfileToSalesperson(me)] : [],
      shops: ((shopsRes.data as ShopRow[] | null) || []).map(mapShop),
      orders: ((ordersRes.data as OrderRow[] | null) || []).map(mapOrder),
      stockTransactions: [],
      settings: {
        companyName: settingsRow?.company_name || 'ALMAS',
        currency: settingsRow?.currency || 'AED',
        adminPin: '',
        lowStockThreshold: Number(settingsRow?.low_stock_threshold) || 15,
      },
      revision: nextRev(),
      lastUpdated: fmtDate(new Date().toISOString()),
      totalOrderCount: (ordersRes.data || []).length,
      totalTxCount: 0,
    });
  }

  // Admin scope: parallel indexed queries + exact counts
  const [productsRes, profilesRes, shopsRes, ordersRes, txRes, settingsRes, orderCountRes, txCountRes] =
    await Promise.all([
      client
        .from('products')
        .select('id, category, name, unit, price, stock, status')
        .order('id', { ascending: true }),
      client
        .from('profiles')
        .select('id, code, name, role, status, email')
        .eq('role', 'salesperson')
        .order('code', { ascending: true }),
      client
        .from('shops')
        .select('id, name, area, phone, added_by, created_at')
        .order('name', { ascending: true }),
      client
        .from('orders')
        .select(
          'order_id, date_time, salesperson_id, salesperson_name, shop_name, grand_total, status, notes, edited_at, order_items(product_id, name, unit, qty, price, item_total)'
        )
        .order('date_time', { ascending: false })
        .limit(MAX_RECENT_ORDERS_ADMIN),
      client
        .from('stock_transactions')
        .select('tx_id, date_time, product_id, product_name, type, qty_change, stock_after, ref_id, actor, note')
        .order('date_time', { ascending: false })
        .limit(MAX_RECENT_TX_ADMIN),
      client
        .from('app_settings')
        .select('company_name, currency, low_stock_threshold')
        .eq('id', 1)
        .maybeSingle(),
      client.from('orders').select('order_id', { count: 'exact', head: true }),
      client.from('stock_transactions').select('tx_id', { count: 'exact', head: true }),
    ]);

  assertNoError(productsRes.error, 'Could not load products.');
  assertNoError(profilesRes.error, 'Could not load team list.');
  assertNoError(shopsRes.error, 'Could not load shops.');
  assertNoError(ordersRes.error, 'Could not load orders.');
  assertNoError(txRes.error, 'Could not load stock ledger.');
  assertNoError(settingsRes.error, 'Could not load settings.');

  const settingsRow = settingsRes.data as SettingsRow | null;

  return recordSnapshot(scope, {
    products: ((productsRes.data as ProductRow[] | null) || []).map(mapProduct),
    salespersons: ((profilesRes.data as ProfileRow[] | null) || []).map(mapProfileToSalesperson),
    shops: ((shopsRes.data as ShopRow[] | null) || []).map(mapShop),
    orders: ((ordersRes.data as OrderRow[] | null) || []).map(mapOrder),
    stockTransactions: ((txRes.data as StockTxRow[] | null) || []).map(mapTx),
    settings: {
      companyName: settingsRow?.company_name || 'ALMAS',
      currency: settingsRow?.currency || 'AED',
      adminPin: '',
      lowStockThreshold: Number(settingsRow?.low_stock_threshold) || 15,
    },
    revision: nextRev(),
    lastUpdated: fmtDate(new Date().toISOString()),
    totalOrderCount: orderCountRes.count ?? (ordersRes.data || []).length,
    totalTxCount: txCountRes.count ?? (txRes.data || []).length,
  });
}

async function sbFetchPartial(
  scope: SessionUser,
  dirtyTables: Set<string>,
  base: DistributionDatabase
): Promise<DistributionDatabase> {
  const client = requireClient();
  const next: DistributionDatabase = { ...base };
  const tasks: Promise<void>[] = [];

  if (dirtyTables.has('products')) {
    tasks.push(
      (async () => {
        let query = client
          .from('products')
          .select('id, category, name, unit, price, stock, status');
        if (scope.role === 'salesperson') {
          query = query.eq('status', 'Active').order('category', { ascending: true }).order('name', { ascending: true });
        } else {
          query = query.order('id', { ascending: true });
        }
        const res = await query;
        assertNoError(res.error, 'Could not sync products.');
        next.products = ((res.data as ProductRow[] | null) || []).map(mapProduct);
      })()
    );
  }

  if (dirtyTables.has('shops')) {
    tasks.push(
      (async () => {
        const res = await client
          .from('shops')
          .select('id, name, area, phone, added_by, created_at')
          .order('name', { ascending: true });
        assertNoError(res.error, 'Could not sync shops.');
        next.shops = ((res.data as ShopRow[] | null) || []).map(mapShop);
      })()
    );
  }

  if (dirtyTables.has('app_settings')) {
    tasks.push(
      (async () => {
        const res = await client
          .from('app_settings')
          .select('company_name, currency, low_stock_threshold')
          .eq('id', 1)
          .maybeSingle();
        assertNoError(res.error, 'Could not sync settings.');
        const settingsRow = res.data as SettingsRow | null;
        if (settingsRow) {
          next.settings = {
            ...next.settings,
            companyName: settingsRow.company_name || 'ALMAS',
            currency: settingsRow.currency || 'AED',
            lowStockThreshold: Number(settingsRow.low_stock_threshold) || 15,
          };
        }
      })()
    );
  }

  await Promise.all(tasks);
  next.revision = nextRev();
  next.lastUpdated = fmtDate(new Date().toISOString());
  return recordSnapshot(scope, next);
}

export function sbSubscribeSync(
  onSync: (db: DistributionDatabase) => void,
  scope?: SessionUser | null
): () => void {
  if (!supabase || !scope) return () => {};
  const client = supabase;

  let active = true;
  let pulling = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const dirtyTables = new Set<string>();
  let needsFullPull = false;

  const runPull = async () => {
    if (!active || pulling) return;
    if (document.visibilityState === 'hidden') return;

    const full =
      needsFullPull ||
      dirtyTables.size === 0 ||
      dirtyTables.has('orders') ||
      dirtyTables.has('profiles') ||
      !lastSnapshot ||
      lastSnapshotScopeKey !== scopeKeyOf(scope);

    const tablesSnapshot = new Set(dirtyTables);
    dirtyTables.clear();
    needsFullPull = false;
    pulling = true;

    try {
      const fresh = full
        ? await sbFetchDatabase(scope)
        : await sbFetchPartial(scope, tablesSnapshot, lastSnapshot!);
      if (active) onSync(fresh);
    } catch {
      // Keep current screen intact; next change/reconnect will retry automatically
      tablesSnapshot.forEach((t) => dirtyTables.add(t));
      if (full) needsFullPull = true;
    } finally {
      pulling = false;
      if (active && (needsFullPull || dirtyTables.size > 0) && document.visibilityState === 'visible') {
        schedulePull(undefined, 900);
      }
    }
  };

  const schedulePull = (table?: string, minDelayMs = 650) => {
    if (!active) return;
    if (table) {
      dirtyTables.add(table);
    } else {
      needsFullPull = true;
    }
    if (document.visibilityState === 'hidden') return;

    // Avoid redundant echo fetch immediately after this device just fetched its own write
    const sinceLastDirect = Date.now() - lastDirectFetchAt;
    const echoCooldown = table && sinceLastDirect < 1200 ? 1200 - sinceLastDirect : 0;
    // Add small random jitter (0-350ms) so many phones don't hit Supabase at the exact same ms
    const jitter = Math.floor(Math.random() * 350);
    const delay = Math.max(minDelayMs, echoCooldown) + jitter;

    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void runPull();
    }, delay);
  };

  const channel = client
    .channel(`almas-live-${scope.role}-${scope.id}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => schedulePull('products'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => schedulePull('orders'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shops' }, () => schedulePull('shops'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => schedulePull('profiles'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, () => schedulePull('app_settings'))
    .subscribe();

  const onOnline = () => schedulePull(undefined, 300);
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      schedulePull(undefined, 250);
    }
  };

  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    active = false;
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}

export async function sbSubmitOrder(
  user: SessionUser,
  shopName: string,
  cartItems: CartItem[],
  notes: string
): Promise<{ result: OrderSubmitResult; db: DistributionDatabase }> {
  const client = requireClient();
  const { data, error } = await client.rpc('submit_order', {
    p_shop_name: shopName,
    p_items: cartItems,
    p_notes: notes,
  });

  const db = await sbFetchDatabase(user);
  if (error) {
    return {
      result: {
        success: false,
        code: 'VALIDATION_ERROR',
        message: toSafeErrorMessage(error, 'Could not submit order. Please try again.'),
      },
      db,
    };
  }
  const res = data as OrderSubmitResult;
  if (res.order?.dateTime) {
    res.order.dateTime = fmtDate(res.order.dateTime);
  }
  return { result: res, db };
}

export async function sbSaveProduct(
  payload: Omit<Product, 'id'> & { id?: string }
): Promise<{ success: boolean; message?: string; db: DistributionDatabase }> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_save_product', {
    p_id: payload.id || null,
    p_category: payload.category,
    p_name: payload.name,
    p_unit: payload.unit,
    p_price: payload.price,
    p_stock: payload.stock,
    p_status: payload.status,
  });
  const db = await sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
  if (error) return { success: false, message: toSafeErrorMessage(error, 'Could not save product.'), db };
  const res = data as { success: boolean; message?: string };
  return {
    success: res.success,
    message: res.success ? undefined : toSafeErrorMessage(res.message, 'Could not save product.'),
    db,
  };
}

export async function sbAdjustStock(
  productId: string,
  deltaQty: number,
  note: string
): Promise<{ success: boolean; message?: string; db: DistributionDatabase }> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_adjust_stock', {
    p_product_id: productId,
    p_delta: deltaQty,
    p_note: note,
  });
  const db = await sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
  if (error) return { success: false, message: toSafeErrorMessage(error, 'Could not update stock.'), db };
  const res = data as { success: boolean; message?: string };
  return {
    success: res.success,
    message: res.success ? undefined : toSafeErrorMessage(res.message, 'Could not update stock.'),
    db,
  };
}

export async function sbDeleteProduct(productId: string): Promise<DistributionDatabase> {
  const client = requireClient();
  const { error } = await client.from('products').delete().eq('id', productId);
  assertNoError(error, 'Could not delete product.');
  return sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
}

export async function sbImportProducts(
  rows: ParsedProductRow[],
  mode: 'merge' | 'replace'
): Promise<{ importedCount: number; db: DistributionDatabase }> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_import_products', {
    p_rows: rows,
    p_mode: mode,
  });
  const db = await sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
  if (error) throw new Error(toSafeErrorMessage(error, 'Could not import products.'));
  const res = data as { success: boolean; importedCount?: number; message?: string };
  if (!res.success) throw new Error(toSafeErrorMessage(res.message, 'Import failed.'));
  return { importedCount: res.importedCount || 0, db };
}

export async function sbSaveSalesperson(
  payload: Omit<Salesperson, 'id'> & { id?: string }
): Promise<{ success: boolean; message?: string; db: DistributionDatabase }> {
  const client = requireClient();
  const adminScope: SessionUser = { role: 'admin', id: 'ADMIN', name: 'Administrator' };
  const cleanPin = String(payload.pin || '').trim();

  // Creating a brand-new Auth user or resetting a password requires the managed Edge Function
  if (!payload.id || cleanPin.length > 0) {
    const { data, error } = await client.functions.invoke('admin-manage-salesperson', {
      body: {
        action: payload.id ? 'update' : 'create',
        id: payload.id,
        name: payload.name.trim(),
        email: payload.email?.trim().toLowerCase(),
        pin: cleanPin,
        status: payload.status,
      },
    });
    const db = await sbFetchDatabase(adminScope);
    if (error) {
      return {
        success: false,
        message: !payload.id
          ? 'Deploy the optional admin-manage-salesperson Edge Function (see supabase/PHASE_3_EDGE_FUNCTION_GUIDE.md) or add the user in Supabase → Authentication → Users.'
          : 'To reset a PIN from this screen, deploy the optional admin-manage-salesperson Edge Function (see supabase/PHASE_3_EDGE_FUNCTION_GUIDE.md).',
        db,
      };
    }
    const res = data as { success?: boolean; message?: string } | null;
    if (!res?.success) {
      return {
        success: false,
        message: toSafeErrorMessage(res?.message, 'Could not save salesperson.'),
        db,
      };
    }
    return { success: true, db };
  }

  // Name/status updates work directly via Admin RLS without needing the Edge Function
  const { error } = await client
    .from('profiles')
    .update({
      name: payload.name.trim().slice(0, 80),
      status: payload.status,
    })
    .eq('code', payload.id);

  const db = await sbFetchDatabase(adminScope);
  if (error) {
    return {
      success: false,
      message: toSafeErrorMessage(error, 'Could not update salesperson.'),
      db,
    };
  }
  return { success: true, db };
}

export async function sbDisableSalesperson(code: string): Promise<DistributionDatabase> {
  const client = requireClient();
  // Safe soft-disable preserves order history and immediately blocks login + RLS access
  const { error } = await client.from('profiles').update({ status: 'Inactive' }).eq('code', code);
  assertNoError(error, 'Could not disable salesperson.');
  return sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
}

export async function sbEditOrder(
  orderId: string,
  shopName: string,
  notes: string,
  editedItems: { productId: string; qty: number; price?: number }[]
): Promise<{ success: boolean; message?: string; db: DistributionDatabase }> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_edit_order', {
    p_order_id: orderId,
    p_shop_name: shopName,
    p_notes: notes,
    p_items: editedItems,
  });
  const db = await sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
  if (error) return { success: false, message: toSafeErrorMessage(error, 'Could not update order.'), db };
  const res = data as { success: boolean; message?: string };
  return {
    success: res.success,
    message: res.success ? undefined : toSafeErrorMessage(res.message, 'Could not update order.'),
    db,
  };
}

export async function sbCancelOrder(
  orderId: string,
  reason: string
): Promise<{ success: boolean; message?: string; db: DistributionDatabase }> {
  const client = requireClient();
  const { data, error } = await client.rpc('admin_cancel_order', {
    p_order_id: orderId,
    p_reason: reason,
  });
  const db = await sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
  if (error) return { success: false, message: toSafeErrorMessage(error, 'Could not cancel order.'), db };
  const res = data as { success: boolean; message?: string };
  return {
    success: res.success,
    message: res.success ? undefined : toSafeErrorMessage(res.message, 'Could not cancel order.'),
    db,
  };
}

export async function sbUpdateSettings(
  patch: Partial<AppSettings>
): Promise<DistributionDatabase> {
  const client = requireClient();
  const updateBody: Record<string, unknown> = {};
  if (patch.companyName !== undefined) {
    updateBody.company_name = patch.companyName.trim().slice(0, 80) || 'ALMAS';
  }
  if (patch.currency !== undefined) {
    updateBody.currency = (patch.currency.trim().replace(/[^a-zA-Z]/g, '').slice(0, 6) || 'AED').toUpperCase();
  }
  if (patch.lowStockThreshold !== undefined) {
    const parsed = Number(patch.lowStockThreshold);
    updateBody.low_stock_threshold =
      Number.isFinite(parsed) && parsed >= 1 ? Math.min(100000, Math.floor(parsed)) : 15;
  }
  if (Object.keys(updateBody).length > 0) {
    const { error } = await client.from('app_settings').update(updateBody).eq('id', 1);
    assertNoError(error, 'Could not save settings.');
  }
  return sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
}

export async function sbSaveShop(
  user: SessionUser | null,
  payload: { id?: string; name: string; area?: string; phone?: string }
): Promise<{ success: boolean; message?: string; shop?: Shop; db: DistributionDatabase }> {
  const client = requireClient();
  const { data, error } = await client.rpc('save_shop_record', {
    p_id: payload.id || null,
    p_name: payload.name,
    p_area: payload.area || '',
    p_phone: payload.phone || '',
  });
  const db = await sbFetchDatabase(user);
  if (error) return { success: false, message: toSafeErrorMessage(error, 'Could not save shop.'), db };
  const res = data as { success: boolean; message?: string; shop?: Shop };
  if (res.shop?.createdAt) res.shop.createdAt = fmtDate(res.shop.createdAt);
  return {
    ...res,
    message: res.success ? undefined : toSafeErrorMessage(res.message, 'Could not save shop.'),
    db,
  };
}

export async function sbDeleteShop(shopId: string): Promise<DistributionDatabase> {
  const client = requireClient();
  const { error } = await client.from('shops').delete().eq('id', shopId);
  assertNoError(error, 'Could not delete shop.');
  return sbFetchDatabase({ role: 'admin', id: 'ADMIN', name: 'Administrator' });
}
