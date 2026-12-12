# order-board

A demo of an internal order app for a small team that keeps its orders in shared Excel files. One shared list of orders that move through steps, a separate view for each person, a dashboard for the owner, and a one-time import of the old Excel data. Plain JavaScript, no build step, no server: the data is invented and stays in the browser.

**Live demo:** https://hive-systems-labs.github.io/order-board/

![order-board screenshot](docs/screenshot.jpg)

## Try it

1. **Switch person** with *Signed in as* at the top of the page. Tomas in the workshop sees only what he has to make, with no prices. Viktor, the owner, sees everything.
2. **Move an order.** As Tomas, press *Start work* on an order. Switch to Viktor: the dashboard has already counted it. Open the order under *All orders* and its history says who did it and when.
3. **Two people, one order.** As Maria, open an order, press *Edit*, then *Have Viktor change this order now*. Change the note yourself and press *Save*. Nothing is overwritten: both versions are shown and you choose.
4. **Bring in the Excel file.** As Viktor, open *Bring in the Excel file* and press *Use the sample file*. Every row that has a problem is listed before anything is imported. After the import, the orders that need a look are listed with a *to check* note until someone marks them as checked.
5. **The small things a shared file cannot do.** Under *All orders*, *Download as Excel* saves the list you are looking at. An order that falls through is cancelled with a reason instead of deleted, and can be put back. Type a known customer into a new order and the contact and address are filled in.
6. Open the page in two windows of the same browser with a different person in each. A change made in one appears in the other.

[*About this demo*](https://hive-systems-labs.github.io/order-board/#about) in the page lists what would go into a first version and what would be left out. Each page has its own address (`#dash`, `#work`, `#all`, `#import`, `#about`), so the Back button works and a page can be linked to. A page the current person does not have falls back to that person's first page.

## Run it locally

There is nothing to install or build. Serve the folder with any static file server and open it:

```
python -m http.server 8000
```

Then open http://localhost:8000/. Opening `index.html` straight from disk also works, except the *Use the sample file* button, which fetches `samples/old-orders.xlsx`.

## How it answers the usual spreadsheet problems

| Problem with the shared file | What the app does | Where |
|---|---|---|
| Two people save the same file and one change is lost | Every order has a version number. A save made from an old version is refused. Changes to different fields are both kept; changes to the same field are shown side by side. | `store.js`, `detail.js` |
| Nobody knows who changed what | Each order keeps a history: who, what, when. | `store.js` |
| Everyone sees everything, or nothing | Each role gets its own pages and its own fields. | `app.js`, `orders.js` |
| The owner has to ask where things stand | The dashboard is counted from the orders: open, late, due in the next 7 days, delivered in the last 7 days, and who each late order is waiting on. | `dash.js` |
| Years of data in a sheet nobody wants to touch | The import matches the columns, reads dates typed in different ways, files one customer spelled several ways under one name, and leaves out rows it cannot use, with the reason. Imported orders that need a look keep that note until someone marks them as checked. | `import.js` |

## What is not real here

- **No server and no passwords.** The data is sample data kept in the browser (`localStorage`), and the person switch stands in for a login. The chosen person is remembered per browser tab (`sessionStorage`). A production build keeps the data in a database such as PostgreSQL behind real accounts, and the version rule runs on the server.
- **Role limits here only hide things on the page.** Anyone can switch person or read the stored data. In a production build the server enforces the limits.
- **"Another window" means another window of the same browser.** Changes travel through the browser's `storage` event, not over a network.
- **The company, customers and orders are invented.** The steps are a guess at a typical process.
- **The import is the simple case:** one sheet of the file (the one that looks most like an order list), one row per order, one item per order. Excel files are read and written with [SheetJS](https://sheetjs.com/), loaded from its CDN the first time it is needed; CSV files are read without it, and if it cannot be loaded *Download as Excel* saves a CSV file instead.
- No automated tests and no backup: those belong to the production build.

`python samples/make_sample.py` rebuilds the sample spreadsheet (needs `openpyxl`).

## Need this for your own team?

Hive Systems Labs builds the production version around your process and your data. [Get in touch](https://hivesystemslabs.com/#contacto) or write to hello@hivesystemslabs.com.

## License

MIT. Built at [Hive Systems Labs](https://github.com/hive-systems-labs).
