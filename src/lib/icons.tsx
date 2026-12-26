"use client";

import {
  Briefcase,
  TrendingUp,
  Utensils,
  Car,
  Home,
  ShoppingBag,
  Heart,
  Wallet,
  Landmark,
  CreditCard,
  PiggyBank,
  Building2,
  Receipt,
  Sparkles,
  Coffee,
  Plane,
  Gamepad2,
  GraduationCap,
  Gift,
  Tag,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  briefcase: Briefcase,
  "trending-up": TrendingUp,
  utensils: Utensils,
  car: Car,
  home: Home,
  "shopping-bag": ShoppingBag,
  heart: Heart,
  wallet: Wallet,
  landmark: Landmark,
  "credit-card": CreditCard,
  "piggy-bank": PiggyBank,
  building: Building2,
  receipt: Receipt,
  sparkles: Sparkles,
  coffee: Coffee,
  plane: Plane,
  gamepad: Gamepad2,
  graduation: GraduationCap,
  gift: Gift,
  tag: Tag,
};

export function getIconComponent(name?: string | null): LucideIcon {
  if (!name) return Tag;
  return ICON_MAP[name] ?? Tag;
}

export function getAccountTypeIcon(type: string): LucideIcon {
  switch (type) {
    case "cash":
      return Wallet;
    case "bank":
      return Landmark;
    case "credit":
      return CreditCard;
    case "investment":
      return TrendingUp;
    case "asset":
      return Building2;
    case "liability":
      return Receipt;
    default:
      return PiggyBank;
  }
}

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  cash: "Cash",
  bank: "Bank Account",
  credit: "Credit Card",
  investment: "Investment",
  asset: "Asset",
  liability: "Liability",
};
