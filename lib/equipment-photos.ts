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
    typeof item.numericId === "number" &&
    item.numericId >= 1 &&
    item.numericId <= 85
  ) {
    return `/images/equipment/item-${item.numericId}.jpg`;
  }

  // Fallback for newly added custom equipment items
  switch (item.category) {
    case "Science Lab":
      return "/images/equipment/item-11.jpg";
    case "Sports Room":
      return "/images/equipment/item-21.jpg";
    case "Media Studio":
      return "/images/equipment/item-30.jpg";
    case "DRRM":
      return "/images/equipment/item-39.jpg";
    case "Maintenance Room":
      return "/images/equipment/item-70.jpg";
    case "Campus Facilities":
      return "/images/equipment/item-78.jpg";
    default:
      return "/images/equipment/item-30.jpg";
  }
}
