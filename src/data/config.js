/* Configuración de ToteBags.
   Edita este archivo para cambiar el número de WhatsApp o los límites de subida. */
export default {
  // Reemplaza este número de ejemplo por el número real de la tienda.
  // Formato: indicativo de país + número, solo dígitos. Colombia: 57 + 10 dígitos.
  whatsappNumber: "573165670949",

  // Límites para el diseño personalizado.
  maxUploadBytes: 5 * 1024 * 1024,
  acceptedTypes: ["image/png", "image/jpeg", "image/webp"],

  // Clave de localStorage donde se guarda el carrito.
  storageKey: "totebags.cart.v1"
};
