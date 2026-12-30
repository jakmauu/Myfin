import React from 'react';
import {
  ArrowLeftRight,
  Banknote,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Car,
  CircleDot,
  Cloud,
  Coffee,
  CreditCard,
  Film,
  Gift,
  GitBranch,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Music,
  PiggyBank,
  Plane,
  PlusCircle,
  Receipt,
  Repeat,
  RotateCcw,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Tag,
  Target,
  TrendingUp,
  Users,
  Utensils,
  Wallet,
  Wifi,
  Zap,
} from 'lucide-react';

const ICON_MAP: Record<
  string,
  React.ComponentType<{ className?: string; style?: React.CSSProperties }>
> = {
  utensils: Utensils,
  coffee: Coffee,
  car: Car,
  'shopping-bag': ShoppingBag,
  shopping: ShoppingBag,
  'shopping-cart': ShoppingCart,
  film: Film,
  'book-open': BookOpen,
  'heart-pulse': HeartPulse,
  receipt: Receipt,
  bolt: Zap,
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
  bank: Landmark,
  smartphone: Smartphone,
  phone: Smartphone,
  banknote: Banknote,
  cash: Banknote,
  'piggy-bank': PiggyBank,
  'credit-card': CreditCard,
  building: Building2,
  home: Home,
  transfer: ArrowLeftRight,
  tag: Tag,
  category: Tag,
  target: Target,
  shield: Shield,
  bell: Bell,
  wifi: Wifi,
  music: Music,
  cloud: Cloud,
  calendar: Calendar,
  chart: TrendingUp,
  flow: GitBranch,
};

export const ICON_OPTIONS = [
  'utensils',
  'coffee',
  'car',
  'shopping-bag',
  'shopping-cart',
  'bolt',
  'music',
  'film',
  'book-open',
  'heart-pulse',
  'receipt',
  'repeat',
  'users',
  'sparkles',
  'plane',
  'briefcase',
  'wallet',
  'laptop',
  'gift',
  'landmark',
  'smartphone',
  'banknote',
  'piggy-bank',
  'target',
  'shield',
  'bell',
  'wifi',
  'cloud',
  'tag',
];

export function MyfinLogoMark({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M3 16 8 8l4 5 5-8 4 3" />
      <path d="M3 21h18" />
    </svg>
  );
}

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
