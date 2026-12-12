export const buyerDisputeReasons = {
  productNotReceived: "El paquete no llegó",
  wrongItem: "Producto diferente al publicado",
  itemDamagedOrDefective: "Producto dañado o defectuoso",
  counterfeit: "Producto no original",
  other: "Otro motivo",
};
export const sellerDisputeReasons = {
  buyerUnresponsive: "El comprador no responde",
  invalidDeliveryInformation: "Datos de entrega incorrectos",
  buyerRequestedChange: "El comprador solicita cambiar el pedido",
  suspectedFraud: "Actividad o solicitud sospechosa",
  abusiveBehavior: "Comportamiento inapropiado",
  other: "Otro motivo",
};
export function disputeReasonOptions(buyer: boolean): [string, string][] {
  return Object.entries(buyer ? buyerDisputeReasons : sellerDisputeReasons);
}
export function buildDisputeReason(
  code: string,
  details: string,
  buyer: boolean,
): string {
  const reasons = buyer ? buyerDisputeReasons : sellerDisputeReasons;
  if (!Object.hasOwn(reasons, code))
    throw new Error("Selecciona un motivo válido para este reclamo.");
  const description = details.trim();
  if (description.length < 5 || description.length > 1000)
    throw new Error("Describe el problema con entre 5 y 1000 caracteres.");
  // Shared Flutter/API contract: reason key followed by a human description.
  return `${code}: ${description}`;
}
export function formatDisputeReason(reason: string): string {
  const separator = reason.indexOf(":");
  const key = (separator < 0 ? reason : reason.slice(0, separator)).trim();
  const labels: Record<string, string> = {
    ...buyerDisputeReasons,
    ...sellerDisputeReasons,
  };
  if (!Object.hasOwn(labels, key)) return reason;
  const details = separator < 0 ? "" : reason.slice(separator + 1).trim();
  return details ? `${labels[key]}: ${details}` : labels[key];
}
