# ADAREDI.COM — Orders & Profit Hub

Full-stack TypeScript order & profit management system for **[adaredi.com](https://adaredi.com)** (ported from `AdarediSystem`), built with **Next.js 15 (App Router)**, **React 19**, **Tailwind CSS (Dark Mode default + Light toggle)**, and **MySQL / TiDB** with automatic **Local JSON** fallback.

## Features

- **Analytics Dashboard (`/dashboard` & `/`)**: Period selector (7d / 30d / 90d / All Time), KPIs (Net Profit, Gross Profit, Total Revenue, COD, Discounts, Delivery Charges, Avg Order Value, Avg Net Profit), Current Month Summary, Daily Revenue & Profit Analysis, breakdowns by District, City, Bedsheet Type (`FLAT` vs `FITTED`), Bed Size, Top Bedding Designs, and Recent Orders.
- **New Order & Edit Order (`/orders/new`, `/orders/[id]/edit`)**: Waybill no, customer & shipping details, Curfox city auto-suggest (auto-fills District), multi-item bedsheet & extra pillowcase rows, live auto-pricing, live profit preview (`Net Profit = Gross Profit − Discount − max(0, Delivery Charge − 400)`), and optional Royal Express (Curfox) push on create.
- **All Orders & Order Detail (`/orders`, `/orders/[id]`)**: Search & filter by Curfox sync status, full itemized view, edit & delete orders, **Royal Express (Curfox)** push sync, delivery charge auto-fetch, and tracking timeline refresh.
- **Profit Settings (`/pricing`)**: Edit selling prices and unit profits for all 10 Flat/Fitted sizes + Extra Pillowcases (`PILLOWCASE`), with factory default reset and historical orders safety guarantee.

## Running Locally

```bash
npm install
npm run dev   # http://localhost:3001
```

## Verification

```bash
npm run typecheck
npm run lint
npm run build
npm run verify
```
