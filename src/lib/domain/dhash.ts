/**
 * dHash de 64 bits a partir de uma imagem reduzida para 9x8 em tons de cinza
 * (72 valores, linha a linha). Cada bit diz se o pixel é mais claro que o vizinho da direita.
 * Imagens iguais ou quase iguais (recortes leves, compressão) têm hashes próximos.
 */
export function dhashFromGray(gray: ArrayLike<number>): string {
  if (gray.length !== 72) throw new Error("dHash espera 9x8 = 72 valores");
  let hex = "";
  for (let row = 0; row < 8; row++) {
    let byte = 0;
    for (let col = 0; col < 8; col++) {
      const left = gray[row * 9 + col];
      const right = gray[row * 9 + col + 1];
      byte = (byte << 1) | (left > right ? 1 : 0);
    }
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

/** Bits diferentes entre dois dHash (0 = idênticos; até ~10 costuma ser a mesma foto) */
export function hammingDistance(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < 16; i += 2) {
    let x = parseInt(a.slice(i, i + 2), 16) ^ parseInt(b.slice(i, i + 2), 16);
    while (x) {
      d += x & 1;
      x >>= 1;
    }
  }
  return d;
}
