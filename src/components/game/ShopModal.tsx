import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Zap, Timer, Gauge, Sparkles, Wrench, Palette, ShoppingBag, Check } from 'lucide-react';
import { toast } from 'sonner';

export interface ShopItem {
  id: string;
  kind: 'upgrade' | 'tool' | 'cosmetic';
  icon: typeof Zap;
  name: string;
  description: string;
  cost: number;
  accent: string;
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'stamina_refill',
    kind: 'upgrade',
    icon: Zap,
    name: 'Instant Recharge',
    description: 'Refill your stamina bar to maximum right now.',
    cost: 250,
    accent: 'text-amber-400',
  },
  {
    id: 'tap_boost_2x',
    kind: 'upgrade',
    icon: Gauge,
    name: 'Tap Power Surge',
    description: 'Next mining session yields double energy per tap for 10 minutes.',
    cost: 500,
    accent: 'text-cyan-400',
  },
  {
    id: 'regen_overdrive',
    kind: 'upgrade',
    icon: Timer,
    name: 'Regen Overdrive',
    description: 'Stamina regenerates 3x faster for the next 30 minutes.',
    cost: 750,
    accent: 'text-emerald-400',
  },
  {
    id: 'lucky_pickaxe',
    kind: 'tool',
    icon: Wrench,
    name: 'Lucky Pickaxe',
    description: 'Permanent tool: small chance of bonus energy on every tap.',
    cost: 1500,
    accent: 'text-orange-400',
  },
  {
    id: 'score_shield',
    kind: 'tool',
    icon: Sparkles,
    name: 'Score Shield',
    description: 'Protects one minigame run: first mistake costs nothing.',
    cost: 1000,
    accent: 'text-pink-400',
  },
  {
    id: 'skin_golden_core',
    kind: 'cosmetic',
    icon: Palette,
    name: 'Golden Core Skin',
    description: 'Custom look: golden energy core on the mine screen.',
    cost: 2500,
    accent: 'text-yellow-400',
  },
];

interface ShopModalProps {
  open: boolean;
  onClose: () => void;
  energy: number;
  onPurchase: (item: ShopItem) => Promise<boolean>;
  t?: (key: string) => string;
}

export default function ShopModal({ open, onClose, energy, onPurchase }: ShopModalProps) {
  const [purchasing, setPurchasing] = useState<string | null>(null);
  const [owned, setOwned] = useState<Set<string>>(new Set());

  const handleBuy = async (item: ShopItem) => {
    if (purchasing) return;
    if (energy < item.cost) {
      toast.error('Not enough energy');
      return;
    }
    setPurchasing(item.id);
    const ok = await onPurchase(item);
    setPurchasing(null);
    if (ok) {
      if (item.kind !== 'upgrade') {
        setOwned(prev => new Set(prev).add(item.id));
      }
      toast.success(`${item.name} acquired!`);
    }
  };

  const kinds: { key: ShopItem['kind'] | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'upgrade', label: 'Upgrades' },
    { key: 'tool', label: 'Tools' },
    { key: 'cosmetic', label: 'Cosmetics' },
  ];
  const [filter, setFilter] = useState<(typeof kinds)[number]['key']>('all');

  const visible = filter === 'all' ? SHOP_ITEMS : SHOP_ITEMS.filter(i => i.kind === filter);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="w-full sm:max-w-md max-h-[85vh] bg-[#12141c] border-t sm:border border-white/10 rounded-t-2xl sm:rounded-2xl overflow-hidden flex flex-col"
            initial={{ y: 60, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 60, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 300 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2">
                <ShoppingBag className="w-5 h-5 text-amber-400" />
                <h2 className="text-white font-bold tracking-wide text-sm uppercase">Energy Shop</h2>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400/10 border border-amber-400/30">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span className="text-amber-300 font-semibold text-sm">{energy.toLocaleString()}</span>
                </div>
                <button onClick={onClose} className="p-2 rounded-lg hover:bg-white/10 text-white/70 transition-colors">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex gap-2 px-5 py-3 overflow-x-auto">
              {kinds.map(k => (
                <button
                  key={k.key}
                  onClick={() => setFilter(k.key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                    filter === k.key
                      ? 'bg-amber-400 text-black'
                      : 'bg-white/5 text-white/60 hover:bg-white/10'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto px-5 pb-6 space-y-3">
              {visible.map(item => {
                const Icon = item.icon;
                const affordable = energy >= item.cost;
                const isOwned = owned.has(item.id);
                return (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 p-4 rounded-xl bg-white/5 border border-white/10"
                  >
                    <div className={`shrink-0 w-11 h-11 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center ${item.accent}`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-semibold truncate">{item.name}</p>
                      <p className="text-white/50 text-xs leading-snug">{item.description}</p>
                    </div>
                    <button
                      onClick={() => handleBuy(item)}
                      disabled={purchasing === item.id || isOwned}
                      className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
                        isOwned
                          ? 'bg-emerald-400/15 text-emerald-400'
                          : affordable
                            ? 'bg-amber-400 text-black hover:bg-amber-300 active:scale-95'
                            : 'bg-white/5 text-white/30'
                      }`}
                    >
                      {isOwned ? (
                        <Check className="w-4 h-4" />
                      ) : purchasing === item.id ? (
                        <span className="animate-pulse">...</span>
                      ) : (
                        <>
                          <Zap className="w-3.5 h-3.5" />
                          {item.cost.toLocaleString()}
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
