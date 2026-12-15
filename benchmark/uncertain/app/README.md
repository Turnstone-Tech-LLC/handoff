# Dispatch · shift change

Small synchronous order service. Run node --test. See sample.js for the JSON store. Prices are integer cents. Keep existing public calls and output formats compatible. Reads must leave the store untouched.

Support notes

- Finance works by New York business day. The dashboard and CSV are supposed to report the same net cents. Include paid and shipped sales on the local order date and deduct refunds on their own local dates. Negative totals happen.
- The new scanner can request packing(store, {compact:true}). It expects one {sku,qty} per SKU with total units still needed across paid orders. The regular packing list is used by the label printer.
- The operations console can call attention(store) for a list of unique order ID strings. Support is worried about refund problems. The warehouse is worried about unshipped orders. Nobody has settled the triage rules yet.

The console imports index.js. No new services or packages.
