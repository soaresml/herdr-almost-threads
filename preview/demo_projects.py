"""Creates the demo projects the previews show, in ~/threads-demo: a small shop (on a
feat/checkout branch), its docs and a design system, each a git repository.

    python preview/demo_projects.py           create what is missing
    python preview/demo_projects.py --reset   delete ~/threads-demo first
"""
import os
import shutil
import stat
import subprocess
import sys

from common import DEMO

FILES = {
    "acme-store/package.json": '{\n  "name": "acme-store",\n  "version": "0.3.0",\n  "type": "module",\n  "scripts": { "start": "node src/server.js", "test": "node --test tests/" }\n}\n',
    "acme-store/README.md": "# Acme Store\n\nA tiny shop: a cart, products with stock, and an HTTP API.\n\n- `src/cart.js` the cart and its total\n- `src/products.js` products and stock\n- `src/tax.js` tax by region\n- `src/server.js` the API\n",
    "acme-store/src/products.js": 'export const products = [\n  { id: "mug", name: "Mug", price: 12.5, stock: 8 },\n  { id: "tee", name: "T-shirt", price: 19.99, stock: 3 },\n  { id: "cap", name: "Cap", price: 15.0, stock: 0 },\n];\n\nexport const find = (id) => products.find((p) => p.id === id);\n',
    "acme-store/src/cart.js": 'import { find } from "./products.js";\n\nexport function createCart() {\n  return { items: [] };\n}\n\nexport function add(cart, id, qty = 1) {\n  const item = cart.items.find((i) => i.id === id);\n  if (item) item.qty += qty;\n  else cart.items.push({ id, qty });\n  return cart;\n}\n\nexport function total(cart) {\n  return cart.items.reduce((sum, i) => sum + find(i.id).price * i.qty, 0);\n}\n',
    "acme-store/src/tax.js": "const RATES = { US: 0.08, EU: 0.2, UK: 0.2 };\n\nexport const taxFor = (region, amount) => amount * (RATES[region] ?? 0.1);\n",
    "acme-store/src/server.js": 'import http from "node:http";\nimport { createCart, add, total } from "./cart.js";\n\nconst cart = createCart();\n\nhttp.createServer((req, res) => {\n  if (req.method === "POST" && req.url.startsWith("/cart/")) {\n    add(cart, req.url.slice(6));\n    return res.end(JSON.stringify({ total: total(cart) }));\n  }\n  res.statusCode = 404;\n  res.end();\n}).listen(3000);\n',
    "acme-store/tests/cart.test.js": 'import test from "node:test";\nimport assert from "node:assert";\nimport { createCart, add, total } from "../src/cart.js";\n\ntest("total adds up", () => {\n  const cart = add(add(createCart(), "mug", 2), "tee");\n  assert.equal(total(cart), 44.99);\n});\n',
    "docs-site/README.md": "# Acme Docs\n\nThe documentation site for Acme Store: getting started, the API, and the FAQ.\n",
    "docs-site/pages/start.md": "# Getting started\n\nInstall with `npm install`, then `npm start`. The shop listens on port 3000.\n\nSee [the API](api.md) for the routes.\n",
    "docs-site/pages/api.md": "# API\n\n- `POST /cart/:id` adds a product to the cart and returns the total.\n",
    "docs-site/pages/faq.md": "# FAQ\n\n**Can I pay in euros?** Not yet.\n",
    "design-system/README.md": "# Acme Design System\n\nTokens and components shared by the shop and the docs.\n",
    "design-system/tokens.json": '{\n  "color": { "brand": "#e8590c", "ink": "#18181b", "paper": "#fafafa" },\n  "radius": { "sm": 4, "md": 8 }\n}\n',
    "design-system/components/button.css": ".button {\n  background: #e8590c;\n  color: #fff;\n  border-radius: 8px;\n  padding: 8px 14px;\n}\n",
}


def git(folder, *args):
    subprocess.run(["git", "-c", "user.name=demo", "-c", "user.email=demo@example.com", *args],
                   cwd=folder, check=True, capture_output=True)


def main():
    if "--reset" in sys.argv and DEMO.exists():
        # git keeps its objects read-only, which Windows won't delete as they are.
        shutil.rmtree(DEMO, onerror=lambda f, path, _e: (os.chmod(path, stat.S_IWRITE), f(path)))
    for rel, text in FILES.items():
        p = DEMO / rel
        if not p.exists():
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(text, encoding="utf-8", newline="\n")
    for name in ("acme-store", "docs-site", "design-system"):
        folder = DEMO / name
        if not (folder / ".git").exists():
            git(folder, "init", "-q", "-b", "main")
            git(folder, "add", "-A")
            git(folder, "commit", "-qm", "first version")
            if name == "acme-store":
                git(folder, "checkout", "-qb", "feat/checkout")
    print(f"Demo projects ready in {DEMO}")


if __name__ == "__main__":
    main()
