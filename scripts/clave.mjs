/**
 * Limpia la clave de la API tal y como se suele pegar: con saltos de línea, espacios, repetida o con texto delante.
 * Es un JWT firmado con HS512, así que la firma mide siempre 86 caracteres.
 */
export function limpiarClave(texto) {
  const junto = (texto ?? '').replace(/[^\w.-]+/g, '');
  return /eyJ[\w-]+\.[\w-]+\.[\w-]{86}/.exec(junto)?.[0] ?? junto;
}
