# Athar - Customer Behavior Discovery (Angular 22)

Dynamic Angular front end built from the Athar design screens.

## Run

    npm install
    npm start          # http://localhost:4200
    npm run build      # production build in dist/athar/browser

Requires Node.js 22 or newer. Routing uses hash URLs, so the build can be hosted on any static server.

## How it works

- Accounts: sign up and log in are stored in the browser (no backend). The name in the welcome line, avatar and profile comes from the signed-in account, and every account has its own data, preferences and notifications.
- Data upload: accepts CSV, TSV, TXT, JSON, JSON Lines, XML, HTML tables, Excel (XLSX, XLS, XLSB), ODS, ZIP and GZ. The format is detected from the file content, not only the extension. Columns are matched flexibly (InvoiceNo, InvoiceDate, Quantity, UnitPrice, CustomerID).
- Analysis: runs in the browser. Returns and rows without a customer are cleaned, then RFM scores and K-Means (k=4) produce the Champions, Loyal, At Risk and Lost segments. Every number on every page is calculated from the uploaded file.
