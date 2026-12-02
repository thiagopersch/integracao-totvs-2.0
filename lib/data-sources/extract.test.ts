import { describe, expect, it } from "vitest";
import { extractPage } from "./extract";

const html = `<html><head><title>Fallback</title></head><body>
<nav><a href="/menu">Menu</a></nav>
<div id="main-content" class="wiki-content">
  <h1 id="title-text">Consulta SQL</h1>
  <p>Use a tabela <b>FLAN</b> para lançamentos.</p>
  <h2>Colunas</h2>
  <ul><li>CODCOLIGADA</li><li>IDLAN</li></ul>
  <table><tr><th>Campo</th><th>Tipo</th></tr><tr><td>IDLAN</td><td>int</td></tr></table>
  <pre>SELECT * FROM FLAN</pre>
  <a href="/display/public/framework/Filha#topo">Filha</a>
  <a href="mailto:a@b.com">mail</a>
  <script>alert(1)</script>
</div>
<footer>rodapé</footer></body></html>`;

describe("extractPage", () => {
  const page = extractPage(html, "https://tdn.totvs.com/display/public/framework/Home");

  it("usa o título do Confluence e o container principal", () => {
    expect(page.title).toBe("Consulta SQL");
    expect(page.text).toContain("Use a tabela FLAN para lançamentos.");
    expect(page.text).not.toContain("Menu");
    expect(page.text).not.toContain("rodapé");
    expect(page.text).not.toContain("alert(1)");
  });

  it("mantém títulos, listas, tabelas e código legíveis", () => {
    expect(page.text).toContain("## Colunas");
    expect(page.text).toContain("- CODCOLIGADA");
    expect(page.text).toContain("Campo | Tipo");
    expect(page.text).toContain("SELECT * FROM FLAN");
  });

  it("devolve links absolutos http(s) sem fragmento", () => {
    expect(page.links).toEqual(["https://tdn.totvs.com/display/public/framework/Filha"]);
  });
});
