/** Telefone, e-mail ou link no texto: o contato passa pelos botões verificados do portal */
export function containsContactInfo(text: string): boolean {
  return /(\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4})|([\w.+-]+@[\w-]+\.[\w.]+)|(https?:\/\/|www\.)|wa\.me/i.test(text);
}
