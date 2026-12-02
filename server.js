const express = require("express");
const path = require("path");
const app = express();
app.use(express.json({ limit: "20kb" }));
app.use(express.static(__dirname));

function findItemId(url) {
  const m = decodeURIComponent(url).match(/\b(MLB-?\d{6,})\b/i);
  return m ? m[1].replace("-", "").toUpperCase() : null;
}
function meta(html, key) {
  const k = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+property=["']${k}["'][^>]+content=["']([^"']+)`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${k}["']`, "i"),
    new RegExp(`<meta[^>]+name=["']${k}["'][^>]+content=["']([^"']+)`, "i")
  ];
  for (const re of patterns) { const m = html.match(re); if (m) return m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"'); }
  return null;
}
async function resolveUrl(input) {
  const u = new URL(input);
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Cole um link HTTP/HTTPS válido.");
  const r = await fetch(u, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0" } });
  return r.url || input;
}
app.post("/api/product", async (req, res) => {
  try {
    const input = String(req.body.url || "").trim();
    if (!input) return res.status(400).json({ error: "Cole o link do produto." });
    const resolved = await resolveUrl(input);
    const id = findItemId(resolved) || findItemId(input);
    let product = null;
    if (id) {
      try {
        const api = await fetch(`https://api.mercadolibre.com/items/${id}`, { headers: { "Accept": "application/json" } });
        if (api.ok) {
          const item = await api.json();
          product = { title: item.title || "", price: item.price ?? null, originalPrice: item.original_price ?? null,
            image: item.thumbnail ? item.thumbnail.replace(/^http:/, "https:") : "" };
        }
      } catch (_) {}
    }
    if (!product || !product.title || !product.image) {
      const page = await fetch(resolved, { headers: { "User-Agent": "Mozilla/5.0" } });
      const html = await page.text();
      product = {
        title: product?.title || meta(html, "og:title") || "",
        price: product?.price ?? (Number(meta(html, "product:price:amount")) || null),
        originalPrice: product?.originalPrice ?? null,
        image: product?.image || meta(html, "og:image") || ""
      };
    }
    if (!product.title) throw new Error("Não consegui ler os dados desse anúncio. Tente o link direto do produto.");
    res.json({ ...product, affiliateLink: input });
  } catch (e) { res.status(422).json({ error: e.message || "Não foi possível consultar o produto." }); }
});
app.listen(process.env.PORT || 3000, () => console.log("Caçadores de Ofertas online"));
