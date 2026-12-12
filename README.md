# order-board

A working sketch of an internal order app for a small team that runs its orders in shared Excel files. One list of orders that moves through steps, a separate view for each person, a dashboard for the owner, and a one-time move of the old Excel data.

**Live demo:** https://hive-systems-labs.github.io/order-board/

![order-board screenshot](docs/screenshot.jpg)

## Try it

1. **Switch person** at the top right. Tomas in the workshop sees only what he has to make, with no prices. Viktor, the owner, sees everything.
2. **Move an order.** As Tomas, press *Start work*. Switch to Viktor: the dashboard and the order history already show it, with the name and the time.
3. **Two people, one order.** As Maria, open an order, press *Edit*, then *Have Tomas change this order now*. Change the note yourself and save. Nothing is overwritten: both versions are shown and you choose.
4. **Bring in the Excel file.** As Viktor, open that page and use the sample file. Every row that has a problem is listed before anything is imported.
5. Open the page in two browser windows with a different person in each. A change made in one appears in the other.

*About this demo* in the page lists what would go into a first version and what would wait.

## How it answers the usual spreadsheet problems

| Problem with the shared file | What the app does | Where |
|---|---|---|
| Two people save the same file and one change is lost | Every order has a version number. A save made from an old version is refused. Changes to different fields are both kept; changes to the same field are shown side by side. | `store.js`, `detail.js` |
| Nobody knows who changed what | Each order keeps a history: who, what, when. | `store.js` |
| Everyone sees everything, or nothing | Each role gets its own pages and its own fields. | `app.js`, `orders.js` |
| The owner has to ask where things stand | The dashboard is counted from the orders: open, late, due this week, delivered this week, and who each late order is waiting on. | `dash.js` |
| Years of data in a sheet nobody wants to touch | The import matches the columns, reads dates typed in different ways, files one customer spelled several ways under one name, and leaves out rows it cannot use, with the reason. | `import.js` |

## What is not real here

- **No server and no passwords.** The data is sample data kept in the browser (`localStorage`), and the person switch stands in for a login. A production build keeps the data in PostgreSQL behind real accounts, and the version rule runs on the server.
- **Role limits here hide things on the page.** In a production build the server enforces them.
- **The company, customers and orders are invented.** The steps are a guess at a typical process.
- The import reads one row per order. Excel files are read with [SheetJS](https://sheetjs.com/), loaded from its CDN when a file is chosen.

`python samples/make_sample.py` rebuilds the sample spreadsheet (needs `openpyxl`).

## Need this for your own team?

Hive Systems Labs builds the production version around your process and your data. [Get in touch](https://hivesystemslabs.com/#contacto) or write to hello@hivesystemslabs.com.

## License

MIT. Built at [Hive Systems Labs](https://github.com/hive-systems-labs).
