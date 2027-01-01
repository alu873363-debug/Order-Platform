-- ============================================================================
-- ALMAS Order Portal — Fast Price & Order Amount Update
-- Updates all 120 product categories/units/prices/stock from your Products CSV
-- and recalculates order_items.price, item_total, and orders.grand_total.
-- Safe to run anytime (idempotent, single transaction).
-- ============================================================================

begin;

insert into public.products (id, category, name, unit, price, stock, status)
values
  ('1001', 'CAP', 'BOUFFANT CAP ( MAGIC / 120 PCS)', 'BOX', 0, 5, 'Active'),
  ('1002', 'CARRY BAGS', '3 STAR BIO CARRY 10*14 (30KG/BAG)', 'BOX', 0, 25, 'Active'),
  ('1003', 'CARRY BAGS', '3 STAR BIO CARRY 13*16 (30KG/BAG)', 'BOX', 0, 24, 'Active'),
  ('1004', 'CARRY BAGS', '3 STAR CARRY 16*20 (30KG/BAG)', 'BOX', 0, 24, 'Active'),
  ('1005', 'CARRY BAGS', 'DOCOMO MW 10*14 (30KG)', 'KGS', 94, 1170, 'Active'),
  ('1006', 'CARRY BAGS', 'DOCOMO MW 13*16 (30KG)', 'KGS', 94, 1950, 'Active'),
  ('1007', 'CARRY BAGS', 'DOCOMO MW 16*20 (30 KG)', 'KGS', 94, 1230, 'Active'),
  ('1008', 'CARRY BAGS', 'MY IDEA MW 10*14 (25KG)', 'KGS', 0, 1250, 'Active'),
  ('1009', 'CARRY BAGS', 'MY IDEA MW 13*16 (25KG)', 'KGS', 0, 2500, 'Active'),
  ('1010', 'CARRY BAGS', 'MY IDEA MW 16*20 (25KG)', 'KGS', 0, 2500, 'Active'),
  ('1011', 'CARRY BAGS', 'NK CARRY COLOUR 200gm', 'PKT', 0, 125, 'Active'),
  ('1012', 'CARRY BAGS', 'SAGAR C 10*14 (25KG)', 'KGS', 0, 674, 'Active'),
  ('1013', 'CARRY BAGS', 'SAGAR C 13*16 (25KG)', 'KGS', 0, 599, 'Active'),
  ('1014', 'CARRY BAGS', 'SAGAR C 16*20 (25KG)', 'KGS', 0, 324, 'Active'),
  ('1015', 'CARRY BAGS', 'SAGAR COLOUR NK (25KG)', 'KGS', 0, 225, 'Active'),
  ('1016', 'CARRY BAGS', 'SAGAR MW 10*14 (30KG)', 'KGS', 0, 600, 'Active'),
  ('1017', 'CARRY BAGS', 'SAGAR MW 13*16 (30 KG)', 'KGS', 0, 1200, 'Active'),
  ('1018', 'CARRY BAGS', 'SAGAR MW 16*20 (30KG)', 'KGS', 0, 750, 'Active'),
  ('1019', 'CLING FILM', 'PVC CLING FILM 600MTR (9 NOX/BOX)', 'BOX', 0, 2, 'Active'),
  ('1020', 'DONA', 'PACK FISHER 4*4 BIO TRAY', 'BOX', 0, 31, 'Active'),
  ('1021', 'FOIL COVER', '10*12 FOIL COVER MAGIC', 'KGS', 0, 488.24, 'Active'),
  ('1022', 'FOIL COVER', '10*14 FOIL COVER MAGIC', 'KGS', 0, 276.65, 'Active'),
  ('1023', 'FOIL COVER', '6*8 FOIL COVER MAGIC', 'KGS', 0, 430.24, 'Active'),
  ('1024', 'FOIL COVER', '7*9 FOIL COVER MAGIC', 'KGS', 0, 396.91, 'Active'),
  ('1025', 'FOIL COVER', '8*10 FOIL COVER MAGIC', 'KGS', 0, 1526.13, 'Active'),
  ('1026', 'FOIL COVER', '9*12 FOIL COVER MAGIC', 'KGS', 0, 472.49, 'Active'),
  ('1027', 'FOIL TRAY', 'FOIL TRAY 250 ML ( ALU SHIELD )', 'BOX', 0, 37, 'Active'),
  ('1028', 'FOIL TRAY', 'FOIL TRAY 450 ML ( ALU SAFE )', 'BOX', 0, 34, 'Active'),
  ('1029', 'FOIL TRAY', 'FOIL TRAY 750 ML ( ALU SHIELD )', 'BOX', 0, 155, 'Active'),
  ('1030', 'GLOVES', 'PREMIUM GLOVES (MAGIC / 300 Packet)', 'BOX', 0, 10, 'Active'),
  ('1031', 'GROCERY BAG', 'H M MONEY GOLD', 'KGS', 206, 2500, 'Active'),
  ('1032', 'GROCERY BAG', 'ROYAL DIOMAND SILKY (30 KG/BAG)', 'BOX', 3360, 97, 'Active'),
  ('1033', 'PAPER CUP', 'PAPER CUP BIO 150 ML (80/PKT)', 'BOX', 0, 2, 'Active'),
  ('1034', 'PAPER CUP', 'PAPER CUP BIO 65 ML (140/PKT)', 'BOX', 0, 15, 'Active'),
  ('1035', 'PAPER CUP', 'PAPER CUP NESCAFE 150 ML (80/PKT)', 'BOX', 0, 28, 'Active'),
  ('1036', 'PAPER CUP', 'PAPER CUP PLAIN 150 ML (80/PKT)', 'BOX', 0, 1, 'Active'),
  ('1037', 'PAPER CUP', 'PAPER CUP PLAIN 210 ML (70/PKT)', 'BOX', 0, 4, 'Active'),
  ('1038', 'PAPER CUP', 'PAPER CUP PRINT 150 ML (80/PKT)', 'BOX', 0, 114, 'Active'),
  ('1039', 'PAPER CUP', 'PAPER CUP PRINT 210 ML (70/PKT)', 'BOX', 0, 10, 'Active'),
  ('1040', 'PAPER CUP', 'PAPER CUP PRINT 65 ML (140/PKT)', 'BOX', 0, 17, 'Active'),
  ('1041', 'PAPER LEAF', 'PAPER LEAF HIMASAGAR (1000/BAG)', 'BOX', 0, 60, 'Active'),
  ('1042', 'PAPER LEAF', 'PAPER LEAF LION BIG (1000/BAG)', 'BOX', 0, 249, 'Active'),
  ('1043', 'PAPER LEAF', 'PAPER LEAF LION SMALL (1000/BAG)', 'BOX', 0, 300, 'Active'),
  ('1044', 'PAPER LID', 'NK LID (250 PKT)', 'PKT', 0, 855, 'Active'),
  ('1045', 'PAPER LID', 'NK LID (450 PKT)', 'PKT', 0, 579, 'Active'),
  ('1046', 'PAPER LID', 'NK LID 750 PKT', 'PKT', 0, 450, 'Active'),
  ('1047', 'PAPER PLATE', 'AM PLATE "6" INCH', 'BOX', 0, 6, 'Active'),
  ('1048', 'PAPER PLATE', 'AM PLATE 9*10', 'BOX', 0, 30, 'Active'),
  ('1049', 'PAPER PLATE', 'NK BIO PLATE 10*10 PKT', 'PKT', 0, 476, 'Active'),
  ('1050', 'PAPER PLATE', 'NK BIO PLATE 10*12 PKT', 'PKT', 0, 535, 'Active'),
  ('1051', 'PAPER PLATE', 'NK PAPER PLATE "5"inch PKT', 'PKT', 0, 196, 'Active'),
  ('1052', 'PAPER PLATE', 'NK PAPER PLATE "6"inch PKT', 'PKT', 0, 864, 'Active'),
  ('1053', 'PAPER PLATE', 'NK PRINT PLATE UROPEAN 9*10 (32 PKT)', 'PKT', 0, 160, 'Active'),
  ('1054', 'PAPER ROLL', 'NK SAREE PRINT ROLL', 'KGS', 0, 208.95, 'Active'),
  ('1055', 'PAPER ROLL', 'NK TABLE CUT SHEET', 'PKT', 0, 100, 'Active'),
  ('1056', 'PAPER ROLL', 'UNBLEACHED PAPER', 'KGS', 0, 9359.1, 'Active'),
  ('1057', 'PLASTIC CONTAINER', 'VM CONTAINER 1000 ML FLAT NATURAL (600 Nos/BOX)', 'BOX', 0, 5, 'Active'),
  ('1058', 'PLASTIC CONTAINER', 'VM CONTAINER 1000 ML RECTANGLE BLACK (750nos/BOX)', 'BOX', 0, 4, 'Active'),
  ('1059', 'PLASTIC CONTAINER', 'VM CONTAINER 1000 ML RECTANGLE NATURAL (750nos/BOX)', 'BOX', 0, 5, 'Active'),
  ('1060', 'PLASTIC CONTAINER', 'VM CONTAINER 1000 ML TALL NATURAL (1000 Nos/BOX)', 'BOX', 0, 10, 'Active'),
  ('1061', 'PLASTIC CONTAINER', 'VM CONTAINER 100 ML NATURAL (2500 Nos/BOX)', 'BOX', 0, 30, 'Active'),
  ('1062', 'PLASTIC CONTAINER', 'VM CONTAINER 25 ML NATURAL (6000 Nos/BOX)', 'BOX', 0, 10, 'Active'),
  ('1063', 'PLASTIC CONTAINER', 'VM CONTAINER 500 ML NATURAL (1000nos/BOX)', 'BOX', 0, 20, 'Active'),
  ('1064', 'PLASTIC CONTAINER', 'VM CONTAINER 750 ML RECTANGLE BLACK (750 Nos/BOX)', 'BOX', 0, 39, 'Active'),
  ('1065', 'PLASTIC CONTAINER', 'VM CONTAINER 750 ML RECTANGLE NATURAL (750 Nos/BOX)', 'BOX', 0, 10, 'Active'),
  ('1066', 'PLASTIC CUP', 'VM 300 ML PLASTIC CUP WITH LID (1000 NOS/BOX)', 'BOX', 0, 10, 'Active'),
  ('1067', 'PLASTIC CUP', 'VM 350 ML PLASTIC CUP WITH LID (1000 NOS/BOX)', 'BOX', 0, 10, 'Active'),
  ('1068', 'SILVER FOIL', 'ALU FOIL FRESH 72 MTRS (25 NOS)', 'BOX', 0, 76, 'Active'),
  ('1069', 'SILVER FOIL', 'FOIL 18 ECONOMY (100nos/BOX)', 'BOX', 0, 10, 'Active'),
  ('1070', 'SILVER FOIL', 'FOIL 9 MTR ECONOMY (100 NOS/BOX)', 'BOX', 0, 10, 'Active'),
  ('1071', 'THERMO PLATE', 'MILACO "10" INCH ROUND (1800 PCS)', 'BOX', 0, 25, 'Active'),
  ('1072', 'THERMO PLATE', 'MILACO "6" INCH (3200 PCS)', 'BOX', 0, 15, 'Active'),
  ('1073', 'THERMO PLATE', 'MILACO "7" INCH ROUND (3000 PCS)', 'BOX', 3060, 13, 'Active'),
  ('1074', 'THERMO PLATE', 'MILACO 4*4 DONA (7500 PCS)', 'BOX', 0, 10, 'Active'),
  ('1075', 'TISSUE', 'CUTTING PAPER FIRST ( CC ) (60 PKT/BAG)', 'BOX', 0, 43, 'Active'),
  ('1076', 'TISSUE', 'TISSU NORMAL ( CC ) (60 PKT/BAG)', 'BOX', 0, 15, 'Active'),
  ('1077', 'WOODEN SPOON', 'WOODEN SPOON 140 MM ( MAGIC/100 PKT)', 'BOX', 0, 23, 'Active'),
  ('1078', 'WOODEN SPOON', 'WOODEN SPOON 160 MM ( MAGIC/ 100 PKT)', 'BOX', 0, 25, 'Active'),
  ('1079', 'CARRY BAGS', 'IDEA MW 10*14 (30KG)', 'BOX', 91, 46, 'Active'),
  ('1080', 'CARRY BAGS', 'IDEA MW 16*20 (30KG)', 'BOX', 91, 19, 'Active'),
  ('1081', 'CARRY BAGS', 'IDEA MW 13*16 (30KG)', 'BOX', 91, 76, 'Active'),
  ('1082', 'HM SHEET', 'HM SHEET 12/12 (30KG)', 'BOX', 0, 4, 'Active'),
  ('1083', 'HM SHEET', 'HM SHEET 15/15 (30KG)', 'BOX', 0, 0, 'Active'),
  ('1084', 'HM SHEET', 'HM SHEET 18/18 (30KG)', 'BOX', 0, 10, 'Active'),
  ('1085', 'CLING FILM', 'EZEE CLING FILM 600 MTR (6 NOS)', 'BOX', 0, 150, 'Active'),
  ('1086', 'CLING FILM', 'EZEE CLING FILM 30 MTR (60 NOS)', 'BOX', 0, 50, 'Active'),
  ('1087', 'CLING FILM', 'EZEE CLING FILM 100 MTR (50 NOS)', 'BOX', 0, 20, 'Active'),
  ('1088', 'CAP', 'EZEE BOUFFANT CAP BLACK (300 PCS)', 'BOX', 0, 3, 'Active'),
  ('1089', 'CAP', 'EZEE BOUFFANT CAP WHITE (300 PCS)', 'BOX', 0, 3, 'Active'),
  ('1090', 'TOOTHPICK', 'TAJ TOOTHPICK (50 NOS)', 'BOX', 0, 47, 'Active'),
  ('1091', 'STRAW', 'PAPER STRAW 8MM (180 PKT)', 'BOX', 0, 7, 'Active'),
  ('1092', 'STRAW', 'PAPER STRAW 6MM (315 PKT)', 'BOX', 0, 20, 'Active'),
  ('1093', 'SOAP', 'HEXAGONAL HANGING SOAP (12 PKT)', 'BOX', 915, 808, 'Active'),
  ('1094', 'CARRY BAG', 'IDEA C 10*14 (30KG)', 'BOX', 0, 8, 'Active'),
  ('1095', 'CARRY BAG', 'IDEA C 13*16 (30 KG)', 'BOX', 0, 35, 'Active'),
  ('1096', 'CARRY BAG', 'IDEA C 16*20 (30 KG)', 'BOX', 0, 57, 'Active'),
  ('1097', 'CARRY BAG', 'KIWI C 10*14 (25KG)', 'BOX', 0, 7, 'Active'),
  ('1098', 'CARRY BAG', 'KIWI C 13*16 (25 KG)', 'BOX', 0, 9, 'Active'),
  ('1099', 'CARRY BAG', 'KIWI C 16*20  (25 KG)', 'BOX', 0, 0, 'Active'),
  ('1100', 'CARRY BAGS', 'SUPER DIAMOND LD 10*14 (25 KG)', 'BOX', 0, 32, 'Active'),
  ('1101', 'CARRY BAGS', 'SUPER DIAMOND LD 13*16 (25 KG)', 'BOX', 0, 33, 'Active'),
  ('1102', 'CARRY BAGS', 'SUPER DIAMOND LD 16*20 (25 KG )', 'BOX', 0, 44, 'Active'),
  ('1103', 'THERMO PLATE', '"10" ROUND BEST (1500 PCS)', 'BOX', 2100, 162, 'Active'),
  ('1104', 'THERMO PLATE', '"6" ROUND BEST (4800 PCS)', 'BOX', 0, 0, 'Active'),
  ('1105', 'THERMO PLATE', '"6" BOWL BEST (3600 PCS)', 'BOX', 0, 38, 'Active'),
  ('1106', 'THERMO PLATE', '4*4 DONA BEST (9000 PCS)', 'BOX', 0, 7, 'Active'),
  ('1107', 'CARRY BAG', 'RRR 10*14 (850 PKT/BAG)', 'BAG', 0, 17, 'Active'),
  ('1108', 'CARRY BAG', 'RRR 13*16 (450 PKT/BAG)', 'BAG', 0, 8, 'Active'),
  ('1109', 'CARRY BAG', 'RRR 16*20 (280 PKT/BAG)', 'BAG', 0, 19, 'Active'),
  ('1110', 'SPOON', 'FOOD KING SPOON WHITE (100 PKT)', 'BOX', 0, 0, 'Active'),
  ('1111', 'SPOON', 'BIG SPOON  (100 PKT)', 'BOX', 0, 0, 'Active'),
  ('1112', 'TISSUE', 'VIP TISSUE (100 PKT)', 'BOX', 0, 0, 'Active'),
  ('1113', 'SPOON', 'KIA SPOON  (50 PKT)', 'BOX', 0, 0, 'Active'),
  ('1114', 'POLYTHENE COVER', 'PP COVER 8*12', 'KGS', 0, 0, 'Active'),
  ('1115', 'POLYTHENE COVER', 'PP COVER 8*16', 'KGS', 0, 0, 'Active'),
  ('1116', 'GENERAL', 'PAPER CUP BIO PRINT 210 ML (55/PKT)', 'BOX', 0, 37, 'Active'),
  ('1117', 'TISSUE', 'TISSUE ENERGY BIG', 'PKT', 0, 1600, 'Active'),
  ('1118', 'TISSUE', 'TISSUE ENERGY SMALL', 'PKT', 0, 2000, 'Active'),
  ('1119', 'TISSUE', 'TISSUE IDEAL BIG', 'PKT', 0, 2000, 'Active'),
  ('1120', 'TISSUE', 'TISSUE IDEAL SMALL', 'PKT', 0, 3500, 'Active')
on conflict (id) do update set
  category = excluded.category,
  name = excluded.name,
  unit = excluded.unit,
  price = excluded.price,
  stock = excluded.stock,
  status = excluded.status;

-- Backfill unit prices & line totals on migrated order items (only where price is currently 0)
update public.order_items oi
set
  name = p.name,
  unit = p.unit,
  price = p.price,
  item_total = round((oi.qty * p.price)::numeric, 2)
from public.products p
where oi.product_id = p.id
  and oi.price = 0
  and p.price > 0;

-- Recalculate every order grand_total from its line items
update public.orders o
set grand_total = coalesce((
  select round(sum(oi.item_total)::numeric, 2)
  from public.order_items oi
  where oi.order_id = o.order_id
), 0);

commit;

-- Verification summary
select
  (select count(*) from public.products where price > 0) as priced_products,
  (select count(*) from public.orders where grand_total > 0) as valued_orders,
  (select coalesce(sum(grand_total), 0) from public.orders where status = 'CONFIRMED') as confirmed_revenue;
