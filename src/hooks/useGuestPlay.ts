import { useState, useRef, useCallback, useEffect } from 'react';

export const GUEST_MAX_STAMINA = 100;

const STORAGE_KEY = 'ace-flow-guest-state';

interface GuestState {
  energy: number;
  savedAt: number;
}

const loadGuestState = (): GuestState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed.energy === 'number' && parsed.energy >= 0) {
        return { energy: parsed.energy, savedAt: Date.now() };
      }
    }
  } catch { /* corrupted storage — start fresh */ }
  return { energy: 0, savedAt: Date.now() };
};

export const useGuestPlay = () => {
  const saved = loadGuestState();
  const [stamina, setStamina] = useState(GUEST_MAX_STAMINA);
  const [energy, setEnergy] = useState(saved.energy);
  const staminaRef = useRef(GUEST_MAX_STAMINA);
  const energyRef = useRef(saved.energy);

  // Persist energy so guest progress survives page reloads
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ energy: energyRef.current, savedAt: Date.now() }));
    } catch { /* storage full or blocked — skip */ }
  }, [energy]);

  // Regenerate 1 stamina per minute
  useEffect(() => {
    const interval = setInterval(() => {
      if (staminaRef.current < GUEST_MAX_STAMINA) {
        staminaRef.current += 1;
        setStamina(staminaRef.current);
      }
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  const tap = useCallback(async () => {
    if (staminaRef.current <= 0) return false;
    staminaRef.current -= 1;
    energyRef.current += 1;
    setStamina(staminaRef.current);
    setEnergy(energyRef.current);
    return true;
  }, []);

  const addEnergy = useCallback((amount: number) => {
    if (amount <= 0) return;
    energyRef.current += amount;
    setEnergy(energyRef.current);
  }, []);

  const spendEnergy = useCallback((amount: number): boolean => {
    if (amount <= 0 || energyRef.current < amount) return false;
    energyRef.current -= amount;
    setEnergy(energyRef.current);
    return true;
  }, []);

  return { stamina, energy, tap, addEnergy, spendEnergy };
};
