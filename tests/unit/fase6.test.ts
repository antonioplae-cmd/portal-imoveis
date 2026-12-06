import { describe, expect, it } from "vitest";
import { sniffFileType, IMAGE_KINDS, VIDEO_KINDS, DOCUMENT_KINDS } from "@/lib/domain/file-type";
import { contentSecurityPolicy, originOf, STATIC_SECURITY_HEADERS } from "@/lib/security/headers";
import { locationUrl } from "@/lib/urls";

const bytes = (head: number[] | string, total = 32) => {
  const arr = typeof head === "string" ? Array.from(head, (c) => c.charCodeAt(0)) : head;
  const out = new Uint8Array(total);
  out.set(arr);
  return out;
};

describe("tipo real do arquivo enviado", () => {
  it("reconhece as assinaturas dos formatos aceitos", () => {
    expect(sniffFileType(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpeg");
    expect(sniffFileType(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(sniffFileType(bytes("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
    expect(sniffFileType(bytes("\0\0\0\x18ftypmp42"))).toBe("mp4");
    expect(sniffFileType(bytes([0x1a, 0x45, 0xdf, 0xa3]))).toBe("webm");
    expect(sniffFileType(bytes("%PDF-1.7"))).toBe("pdf");
  });

  it("recusa o que se passa por imagem: HTML, SVG, executável, arquivo curto", () => {
    expect(sniffFileType(bytes("<!DOCTYPE html><script>"))).toBeNull();
    expect(sniffFileType(bytes('<svg xmlns="http://www.w3.org'))).toBeNull();
    expect(sniffFileType(bytes("MZ\x90\0"))).toBeNull();
    expect(sniffFileType(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
    expect(sniffFileType(bytes("RIFF\0\0\0\0WAVEfmt "))).toBeNull();
  });

  it("cada envio aceita só os seus tipos", () => {
    expect(IMAGE_KINDS).not.toContain("pdf");
    expect(VIDEO_KINDS).toEqual(["mp4", "webm"]);
    expect(DOCUMENT_KINDS).toContain("pdf");
  });
});

describe("cabeçalhos de segurança", () => {
  it("CSP de produção: nonce, sem eval, sem frames, só os domínios necessários", () => {
    const csp = contentSecurityPolicy("abc123", false);
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).toContain("https://viacep.com.br");
  });

  it("CSP de desenvolvimento libera o eval e o websocket do Next", () => {
    const csp = contentSecurityPolicy("n", true);
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("servidor de mapa com subdomínio variável vira curinga", () => {
    expect(originOf("https://{s}.tile.example.com/{z}/{x}/{y}.png")).toBe("https://*.tile.example.com");
    expect(originOf("https://tile.openstreetmap.org/{z}/{x}/{y}.png")).toBe("https://tile.openstreetmap.org");
    expect(originOf("não é url")).toBeNull();
  });

  it("cabeçalhos fixos: sem embutir em outro site, sem sniffing, HSTS", () => {
    const h = Object.fromEntries(STATIC_SECURITY_HEADERS.map((x) => [x.key, x.value]));
    expect(h["X-Frame-Options"]).toBe("DENY");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Strict-Transport-Security"]).toContain("max-age=");
    expect(h["Permissions-Policy"]).toContain("camera=()");
  });
});

describe("endereços das páginas de cidade e bairro", () => {
  it("monta /venda e /aluguel com cidade e bairro", () => {
    expect(locationUrl("sale", "sao-paulo")).toBe("/venda/sao-paulo");
    expect(locationUrl("rent", "sao-paulo", "pinheiros")).toBe("/aluguel/sao-paulo/pinheiros");
    expect(locationUrl("rent", "sao-paulo", null)).toBe("/aluguel/sao-paulo");
  });
});
