"""Builds old-orders.xlsx: an invented orders sheet with the usual problems of a shared Excel file.
Run: python samples/make_sample.py  (needs openpyxl)"""
import datetime as dt
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

D = dt.date
ROWS = [
    # Order #, Client, Phone / email, Deliver to, What, Qty, Price EUR, Due, Status, Comments
    [880, "Harbour Lights Hotel", "Rita Moss, 555 0183", "1 Seafront Parade", "Room number plates", 48, 14, D(2026, 11, 20), "delivered", ""],
    [881, "Pinewood Nursery", "555 0116", "Pinewood Lane", "Plant labels, printed", 800, 0.12, D(2026, 11, 24), "Delivered", ""],
    [882, "harbour lights hotel", "Rita Moss", "1 Seafront Parade", "Lobby directory sign", 1, 520, "02/12/2026", "done", "paid"],
    [883, "Fenwick & Sons Joinery", "Carl Fenwick, 555 0171", "Yard 3, Canal Street", "Van lettering", 2, 180, "05.12.2026", "DONE", ""],
    [884, "Pinewood Nursery Ltd", "555 0116", "Pinewood Lane", "Price boards, outdoor", 6, 42, D(2026, 12, 9), "shipped", "left with neighbour"],
    [885, "Blue Door Yoga", "Isla Brandt, 555 0128", "14 Chapel Row", "Window vinyl", 1, 160, "11 Dec 2026", "sent", ""],
    [886, "Fenwick and Sons Joinery", "Carl Fenwick", "Yard 3, Canal Street", "Site safety signs", 15, 19, D(2026, 12, 14), "ready", ""],
    [887, "Harbour Lights Hotel Ltd.", "Rita Moss, 555 0183", "1 Seafront Parade", "Menu holders, engraved", 30, 11.5, "15/12/2026", "in progress", "logo file from Rita"],
    [888, "Corner Table Bistro", "Marc Oduya, 555 0145", "9 Bridge Street", "Menus A3, laminated", 40, "3,50", D(2026, 12, 16), "WIP", ""],
    [889, "Blue Door Yoga", "Isla Brandt, 555 0128", "14 Chapel Row", "Class timetable board", 1, 95, "17/12/2026", "in progress", ""],
    [890, "Tidewater Surveyors", "Hugo Lang, 555 0137", "Office 2, Dock House", "Hi-vis jacket prints", 12, 9, "18 Dec", "confirmed", ""],
    [890, "Tidewater Surveyors", "Hugo Lang, 555 0137", "Office 2, Dock House", "Hi-vis jacket prints", 12, 9, "18 Dec", "confirmed", "entered twice?"],
    [891, "Corner Table Bistro", "Marc Oduya", "9 Bridge Street", "Pavement sign", 1, 140, D(2026, 12, 19), "confirmed", ""],
    [892, "", "555 0102", "", "Banner 3 m", 1, 85, D(2026, 12, 19), "new", "who is this for??"],
    [893, "Pinewood nursery", "555 0116", "Pinewood Lane", "Gift vouchers", 200, 0.4, "asap", "new", "before Christmas"],
    [894, "Old Mill Brewery", "Dana Whit, 555 0162", "The Old Mill", "Tap handle badges", 24, 7.5, "22/12/2026", "ok", ""],
    [895, "Tidewater Surveyors", "Hugo Lang", "Office 2, Dock House", "Boundary marker plates", 60, 4, D(2026, 12, 23), "waiting for Hugo", ""],
    [896, "Old Mill Brewery", "Dana Whit, 555 0162", "The Old Mill", "", 1, 0, D(2026, 12, 29), "new", "call Dana, order not clear"],
    [897, "Blue Door Yoga", "Isla Brandt, 555 0128", "14 Chapel Row", "Studio mirror decals", 4, 35, D(2026, 12, 18), "cancelled", "Isla changed her mind"],
    ["", "Blue Door Yoga", "Isla Brandt", "14 Chapel Row", "Gift cards", 100, 0.6, "05/01/2027", "", ""],
    [898, "Corner Table Bistro", "Marc Oduya, 555 0145", "9 Bridge Street", "New year menu inserts", 120, 0.8, "30-12-26", "new", ""],
    [899, "Fenwick & Sons Joinery", "Carl Fenwick, 555 0171", "Yard 3, Canal Street", "Workshop door sign", 1, 75, D(2027, 1, 8), "new", ""],
    [900, "Old Mill Brewery", "Dana Whit, 555 0162", "The Old Mill", "Beer mats, printed", 2000, 0.06, D(2027, 1, 12), "quote", ""],
    [901, "HARBOUR LIGHTS HOTEL", "Rita Moss, 555 0183", "1 Seafront Parade", "Lift lobby signs", 3, 64, "15/01/2027", "quote", "Rita to confirm sizes"],
]
HEAD = ["Order #", "Client", "Phone / email", "Deliver to", "What", "Qty", "Price EUR", "Due", "Status", "Comments", "Total"]
wb = Workbook()
ws = wb.active
ws.title = "Orders"
ws.append(["ORDERS 2026 - do not sort!! (ask before changing formulas)"])
ws["A1"].font = Font(bold=True, color="C00000")
ws.append(HEAD)
for c in ws[2]:
    c.font = Font(bold=True)
    c.fill = PatternFill("solid", fgColor="FFF2CC")
for r in ROWS:
    n = ws.max_row + 1
    ws.append(r + ['=IF(ISNUMBER(G%d),F%d*G%d,"")' % (n, n, n)])  # the formula column nobody wants to touch
for row in ws.iter_rows(min_row=3):
    if isinstance(row[7].value, dt.date):
        row[7].number_format = "DD/MM/YYYY"
    row[10].number_format = "#,##0.00"
last = ws.max_row
ws.append([])
ws.append(["", "", "", "", "TOTAL", "", "", "", "", "", "=SUM(K3:K%d)" % last])
for c in ws[ws.max_row]:
    c.font = Font(bold=True)
ws.cell(ws.max_row, 11).number_format = "#,##0.00"
for col, w in zip("ABCDEFGHIJK", [9, 26, 24, 24, 26, 7, 10, 13, 16, 24, 11]):
    ws.column_dimensions[col].width = w
out = Path(__file__).with_name("old-orders.xlsx")
wb.save(out)
print(out, len(ROWS), "rows")
