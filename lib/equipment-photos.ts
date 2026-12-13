export function parseEquipmentNumericId(
  equipmentId?: string,
  matchedNumericId?: number
): number | undefined {
  if (typeof matchedNumericId === "number" && Number.isFinite(matchedNumericId)) {
    return matchedNumericId;
  }
  if (!equipmentId) return undefined;
  const legacyMatch = equipmentId.trim().match(/^(?:eq-)?(\d{1,4})$/i);
  return legacyMatch ? Number(legacyMatch[1]) : undefined;
}

export function getEquipmentPhotoUrl(item: {
  numericId?: number;
  name: string;
  category: string;
  imageUrl?: string;
}): string {
  if (item.imageUrl && item.imageUrl.trim()) {
    return item.imageUrl.trim();
  }
  if (item.numericId === 22) {
    return "/images/equipment/item-22.png";
  }

  if (item.numericId === 27) {
    return "/images/equipment/item-27.png";
  }

  if (item.numericId === 40) {
    return "/images/equipment/item-40.png";
  }

  if (item.numericId === 44) {
    return "/images/equipment/item-44.png";
  }

  if (item.numericId === 67) {
    return "/images/equipment/item-67.png";
  }

  if (item.numericId === 68) {
    return "/images/equipment/item-68.png";
  }

  if (item.numericId === 71) {
    return "/images/equipment/item-71.png";
  }

  if (item.numericId === 72) {
    return "/images/equipment/item-72.png";
  }

  if (
    item.numericId === 86 ||
    (item.category === "Campus Facilities" &&
      item.name.toLowerCase().includes("gym"))
  ) {
    return "/images/equipment/court-balls.jpg";
  }

  if (
    typeof item.numericId === "number" &&
    item.numericId >= 1 &&
    item.numericId <= 85
  ) {
    return `/images/equipment/item-${item.numericId}.jpg`;
  }

  // Fallback for newly added custom equipment/facility items
  switch (item.category) {
    case "Science Lab":
      return "/images/equipment/item-11.jpg";
    case "Sports Room":
      return "/images/equipment/item-21.jpg";
    case "Gymnasium":
      return "/images/equipment/court-balls.jpg";
    case "Media Studio":
      return "/images/equipment/item-30.jpg";
    case "DRRM":
      return "/images/equipment/item-39.jpg";
    case "Maintenance Room":
      return "/images/equipment/item-70.jpg";
    case "Campus Facilities":
      return "/images/equipment/item-80.jpg";
    default:
      return "/images/equipment/item-30.jpg";
  }
}
