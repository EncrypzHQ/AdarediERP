import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const PORT = 3199;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const TMP_DB = path.join(os.tmpdir(), `adaredi-sys-verify-${Date.now()}.json`);

async function waitForHealth(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Server did not become healthy in time");
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log("Starting ADAREDI Orders & Profit Hub verification server...");
  const server = spawn("npx", ["next", "start", "-p", String(PORT)], {
    env: { ...process.env, ADAREDI_DB_PATH: TMP_DB },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    const health = await waitForHealth();
    assert(health.ok === true, "Health ok");
    console.log("✓ /api/health OK", health.counts);

    // 1. Verify all pages return 200
    for (const route of ["/", "/dashboard", "/orders", "/orders/new", "/orders/1", "/pricing"]) {
      const res = await fetch(`${BASE_URL}${route}`);
      assert(res.status === 200, `GET ${route} returned ${res.status}`);
      console.log(`✓ GET ${route} -> 200`);
    }

    // 2. Dashboard API
    const dashRes = await fetch(`${BASE_URL}/api/dashboard?days=30`);
    const dash = await dashRes.json();
    assert(dash.totalOrders === 6, `Expected 6 seed orders, got ${dash.totalOrders}`);
    console.log("✓ GET /api/dashboard?days=30 -> 6 orders, netProfit:", dash.netProfit);

    // 3. Create Order API (with deliveryCharge=500 -> deduction 100, discount=50)
    const createRes = await fetch(`${BASE_URL}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        waybillNo: "WB99901",
        customerName: "Test Customer",
        primaryPhone: "0771234567",
        address: "12 Temple Rd",
        nearestCity: "Kandy",
        district: "Kandy",
        deliveryCharge: 500,
        discount: 50,
        codValue: 2600,
        items: [
          {
            bedsheetType: "FITTED",
            bedSize: "QUEEN",
            beddingDesign: "Floral Blue",
            quantity: 1,
            pillowcaseQuantity: 2,
          },
        ],
      }),
    });
    assert(createRes.status === 201, `Create order returned ${createRes.status}`);
    const created = await createRes.json();
    // FITTED QUEEN: 2150 + 2*220 = 2590 selling; profit: 1320 + 2*125 = 1570; net = 1570 - 50 - 100 = 1420
    assert(created.totalSellingPrice === 2590, `Expected 2590 selling, got ${created.totalSellingPrice}`);
    assert(created.grossProfit === 1570, `Expected 1570 gross profit, got ${created.grossProfit}`);
    assert(created.netProfit === 1420, `Expected 1420 net profit, got ${created.netProfit}`);
    console.log("✓ POST /api/orders -> exact profit math verified (Net 1420)");

    // 4. Waybill lookup & Delete
    const wbRes = await fetch(`${BASE_URL}/api/orders/waybill/WB99901`);
    assert(wbRes.status === 200, "Waybill lookup succeeded");
    const delRes = await fetch(`${BASE_URL}/api/orders/${created.id}`, {
      method: "DELETE",
    });
    assert(delRes.status === 204, "Delete order returned 204");
    console.log("✓ GET by waybill & DELETE /api/orders/[id] -> OK");

    // 5. Pricing rules update + reset
    const putPriceRes = await fetch(`${BASE_URL}/api/orders/pricing`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify([
        { itemKey: "FLAT_SINGLE", sellingPrice: 1500, unitProfit: 800 },
      ]),
    });
    assert(putPriceRes.status === 200, "PUT /api/orders/pricing -> 200");
    const resetRes = await fetch(`${BASE_URL}/api/orders/pricing/reset`, {
      method: "POST",
    });
    assert(resetRes.status === 200, "POST /api/orders/pricing/reset -> 200");
    console.log("✓ Pricing update & factory reset -> OK");

    // 6. Curfox city autocomplete
    const cityRes = await fetch(`${BASE_URL}/api/curfox/cities?q=Kandy`);
    const cities = await cityRes.json();
    assert(Array.isArray(cities) && cities.length > 0, "City autocomplete returned results");
    console.log("✓ GET /api/curfox/cities?q=Kandy -> OK");

    console.log("\nALL ADAREDI SYSTEM VERIFICATION CHECKS PASSED!");
  } finally {
    server.kill("SIGKILL");
    await fs.rm(TMP_DB, { force: true }).catch(() => {});
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
