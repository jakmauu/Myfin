import React from 'react';
import {
  ArrowLeftRight,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  Car,
  CircleDot,
  Coffee,
  CreditCard,
  Film,
  Gift,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  PiggyBank,
  Plane,
  PlusCircle,
  Receipt,
  Repeat,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  Users,
  Utensils,
  Wallet,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  utensils: Utensils,
  coffee: Coffee,
  car: Car,
  'shopping-bag': ShoppingBag,
  'shopping-cart': ShoppingCart,
  film: Film,
  'book-open': BookOpen,
  'heart-pulse': HeartPulse,
  receipt: Receipt,
  repeat: Repeat,
  users: Users,
  sparkles: Sparkles,
  plane: Plane,
  'circle-dot': CircleDot,
  briefcase: Briefcase,
  wallet: Wallet,
  laptop: Laptop,
  'rotate-ccw': RotateCcw,
  gift: Gift,
  'plus-circle': PlusCircle,
  landmark: Landmark,
  smartphone: Smartphone,
  banknote: Banknote,
  'piggy-bank': PiggyBank,
  'credit-card': CreditCard,
  building: Building2,
  home: Home,
  transfer: ArrowLeftRight,
  tag: Tag,
};

export const ICON_OPTIONS = Object.keys(ICON_MAP);

export function DynamicIcon({
  name,
  className = 'w-5 h-5',
  style,
}: {
  name?: string | null;
  className?: string;
  style?: React.CSSProperties;
}) {
  const IconComp = (name && ICON_MAP[name]) || Tag;
  return <IconComp className={className} style={style} aria-hidden="true" />;
}
