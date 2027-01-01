import { createClient } from "https://esm.sh/@supabase/supabase-js@2.93.3";
import {
  ARENA_DAILY_BATTLE_LIMIT,
  BUILDING_CATALOG,
  BUILDING_PREREQUISITES,
  BUILDING_SLOT_IDS,
  CARD_HANGAR_SLOT_ID,
  CENTRAL_ENERGY_SLOT_ID,
  COLOSSEUM_SLOT_ID,
  DEFENSE_CENTER_SLOT_ID,
  GAME_CATALOG,
  LABORATORY_SLOT_ID,
  ORBITAL_STATION_SLOT_ID,
  REFINERY_SLOT_ID,
  SPACE_HANGAR_SLOT_ID,
  SURFACE_MINE_SLOT_ID,
  UNDERGROUND_MINE_SLOT_ID,
  dataProductionRate,
  type BuildingSlotId,
  type GameDefinition,
  mineralProductionRate,
  minigameBonusMultiplier,
  mineEnergyProductionRate,
  pickBotDeck,
  regenBonusMultiplier,
  simulateBattle,
  starterDeck,
} from "./buildings.ts";

const ALLOWED_ORIGINS = [
  'https://ace.alienflow.space',
  'https://ljasfllzyeoxvfozzple.supabase.co',
  'https://telegram.org',
  'https://web.telegram.org',
  'http://localhost:5173',
  'http://localhost:8080',
];

function getCorsHeaders(origin: string | null) {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-telegram-init-data',
  };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  return headers;
}

// Validate Telegram WebApp initData
async function validateTelegramInitData(initData: string, botToken: string): Promise<{ valid: boolean; user?: { id: number; username?: string; first_name?: string }; startParam?: string }> {
  try {
    const params = new URLSearchParams(initData);
    const hash = params.get('hash');
    if (!hash) return { valid: false };
    
    // Extract start_param before deleting hash
    const startParam = params.get('start_param') || undefined;
    
    params.delete('hash');
    
    const dataCheckString = Array.from(params.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => `${key}=${value}`)
      .join('\n');
    
    const encoder = new TextEncoder();
    const secretKeyData = await crypto.subtle.importKey(
      'raw',
      encoder.encode('WebAppData'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    
    const secretKey = await crypto.subtle.sign(
      'HMAC',
      secretKeyData,
      encoder.encode(botToken)
    );
    
    const keyForData = await crypto.subtle.importKey(
      'raw',
      secretKey,
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    
    const calculatedHashBuffer = await crypto.subtle.sign(
      'HMAC',
      keyForData,
      encoder.encode(dataCheckString)
    );
    
    const calculatedHash = Array.from(new Uint8Array(calculatedHashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');
    
    if (calculatedHash !== hash) {
      return { valid: false };
    }
    
    // Replay protection: reject initData older than 1 hour
    const authDate = parseInt(params.get('auth_date') || '0', 10);
    if (!authDate || (Math.floor(Date.now() / 1000) - authDate) > 3600) {
      return { valid: false };
    }
    
    const userStr = params.get('user');
    if (!userStr) return { valid: false };
    
    const user = JSON.parse(userStr);
    return { valid: true, user, startParam };
  } catch (error) {
    console.error('Telegram validation failed');
    return { valid: false };
  }
}

function generateReferralCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

// Upgrade catalog
// Achievement catalog
const ACHIEVEMENT_CATALOG = [
  { id: 'first_tap', name: 'Primer Toque', description: 'Realiza tu primer tap', icon: '👆', reward: 10 },
  { id: 'energy_1k', name: 'Colector', description: 'Alcanza 1,000 energía', icon: '⚡', reward: 100 },
  { id: 'energy_10k', name: 'Minero Experto', description: 'Alcanza 10,000 energía', icon: '💎', reward: 500 },
  { id: 'energy_100k', name: 'Magnate', description: 'Alcanza 100,000 energía', icon: '👑', reward: 2000 },
  { id: 'first_referral', name: 'Embajador', description: 'Invita a tu primer amigo', icon: '🤝', reward: 200 },
  { id: 'referrals_5', name: 'Reclutador', description: 'Invita a 5 amigos', icon: '📡', reward: 500 },
  { id: 'referrals_25', name: 'Líder', description: 'Invita a 25 amigos', icon: '🛸', reward: 2000 },
  { id: 'streak_7', name: 'Constante', description: 'Racha de 7 días', icon: '🔥', reward: 300 },
  { id: 'streak_30', name: 'Dedicado', description: 'Racha de 30 días', icon: '💫', reward: 1500 },
  { id: 'max_upgrade', name: 'Maxed Out', description: 'Lleva una mejora al nivel 5', icon: '🚀', reward: 1000 },
  { id: 'join_clan', name: 'Camarada', description: 'Únete a un clan', icon: '🛡️', reward: 100 },
  { id: 'spin_10', name: 'Apostador', description: 'Gira la ruleta 10 veces', icon: '🎰', reward: 200 },
  { id: 'all_missions', name: 'Completista', description: 'Completa todas las misiones', icon: '✅', reward: 500 },
];

const TOTAL_MISSIONS_COUNT = 9; // Must match frontend MISSIONS array length

// Server-side mission reward catalog (canonical source of truth)
const MISSION_REWARDS: Record<string, number> = {
  tg_channel: 100,
  tg_group: 100,
  x_follow: 100,
  facebook: 50,
  instagram: 50,
  linkedin: 50,
  aitor_visit: 50,
  adex_register: 100,
  atrip_join: 100,
};

async function checkAchievements(supabase: ReturnType<typeof createClient>, profileId: string): Promise<{ id: string; name: string; icon: string; reward: number }[]> {
  // Get profile data
  const { data: profile } = await supabase
    .from('profiles')
    .select('energy, referral_count, daily_streak, clan_id, total_spins, tap_power_level, passive_income_level, max_stamina_level, regen_speed_level')
    .eq('id', profileId)
    .single();

  if (!profile) return [];

  // Get existing achievements
  const { data: existing } = await supabase
    .from('achievements')
    .select('achievement_id')
    .eq('profile_id', profileId);

  const existingIds = new Set((existing || []).map((a: { achievement_id: string }) => a.achievement_id));

  // Get completed missions count
  const { count: missionsCount } = await supabase
    .from('missions_completed')
    .select('id', { count: 'exact', head: true })
    .eq('profile_id', profileId)
    .eq('claimed', true);

  // Evaluate conditions
  const conditions: Record<string, boolean> = {
    first_tap: profile.energy > 0,
    energy_1k: profile.energy >= 1000,
    energy_10k: profile.energy >= 10000,
    energy_100k: profile.energy >= 100000,
    first_referral: profile.referral_count >= 1,
    referrals_5: profile.referral_count >= 5,
    referrals_25: profile.referral_count >= 25,
    streak_7: profile.daily_streak >= 7,
    streak_30: profile.daily_streak >= 30,
    max_upgrade: [profile.tap_power_level, profile.passive_income_level, profile.max_stamina_level, profile.regen_speed_level].some((l: number) => l >= 5),
    join_clan: !!profile.clan_id,
    spin_10: (profile.total_spins || 0) >= 10,
    all_missions: (missionsCount || 0) >= TOTAL_MISSIONS_COUNT,
  };

  const newlyUnlocked: { id: string; name: string; icon: string; reward: number }[] = [];

  for (const achievement of ACHIEVEMENT_CATALOG) {
    if (!existingIds.has(achievement.id) && conditions[achievement.id]) {
      const { error } = await supabase
        .from('achievements')
        .insert({ profile_id: profileId, achievement_id: achievement.id });
      
      if (!error) {
        newlyUnlocked.push({ id: achievement.id, name: achievement.name, icon: achievement.icon, reward: achievement.reward });
      }
    }
  }

  return newlyUnlocked;
}

const UPGRADE_CATALOG: Record<string, { values: number[]; costs: number[]; maxLevel: number }> = {
  tap_power:         { values: [1, 2, 3, 5, 8],         costs: [100, 500, 2000, 8000, 25000],  maxLevel: 5 },
  passive_income:    { values: [0, 5, 15, 30, 60],      costs: [200, 1000, 5000, 15000, 40000], maxLevel: 5 },
  max_stamina:       { values: [100, 200, 500, 1000, 2000], costs: [150, 800, 3000, 10000, 30000], maxLevel: 5 },
  regen_speed:       { values: [1, 2, 3, 5, 8],          costs: [300, 1200, 4000, 12000, 35000], maxLevel: 5 },
  solar_harvester:   { values: [0, 5, 10, 20, 40],      costs: [500, 2000, 8000, 25000, 60000], maxLevel: 5 },
  quantum_reactor:   { values: [0, 5, 10, 15, 25],      costs: [800, 3000, 10000, 30000, 80000], maxLevel: 5 },
  shield_generator:  { values: [0, 1, 2, 3, 5],         costs: [400, 1500, 6000, 18000, 50000], maxLevel: 5 },
  orbital_station:   { values: [0, 50, 100, 200, 500],  costs: [1000, 4000, 15000, 40000, 100000], maxLevel: 5 },
};

// Minigame catalog derived from the shared GAME_CATALOG (server-authoritative)
const MINIGAME_CATALOG: Record<string, { rewardPerPoint: number; maxReward: number; dailyPlayLimit: number; rewardResource: string }> = Object.fromEntries(
  GAME_CATALOG.map(g => [g.id, {
    rewardPerPoint: g.rewardPerPoint,
    maxReward: g.maxReward,
    dailyPlayLimit: g.dailyPlayLimit,
    rewardResource: g.rewardResource,
  }])
);

// Energy pack catalog (must match frontend)
const DAO_WALLET_ADDRESS = "UQDpx7rfaaO-P6-Lnu0IrR1kWEo2Geo1VMx1UYy0IyyCJJ20";
const ENERGY_PACK_CATALOG: Record<string, { staminaGain: number; priceTon: string }> = {
  flux_starter:   { staminaGain: 1000,   priceTon: "0.1" },
  tesla_burst:    { staminaGain: 5000,   priceTon: "0.4" },
  void_core:      { staminaGain: 20000,  priceTon: "1.2" },
  quantum_surge:  { staminaGain: 50000,  priceTon: "3.0" },
  singularity:    { staminaGain: 100000, priceTon: "5.0" },
};

// Must match the 2x boost price in the frontend payments catalog
const MULTIPLIER_PACK_CATALOG = { multiplier: 2, durationHours: 24, priceTon: "0.5" };

async function transactionPaysDao(txHash: string, expectedNano: number): Promise<boolean> {
  const tonResponse = await fetch(
    `https://tonapi.io/v2/blockchain/transactions/${encodeURIComponent(txHash)}`,
    { headers: { 'Accept': 'application/json' } }
  );
  if (!tonResponse.ok) return false;

  const txData = await tonResponse.json();
  const messages = txData?.out_messages || [];
  return messages.some((msg: any) => {
    if (!msg) return false;
    const msgAmount = parseInt(msg.value || '0', 10);
    const msgAddr = msg.destination?.address || msg.recipient?.address;
    return msgAmount >= expectedNano && msgAddr === DAO_WALLET_ADDRESS;
  });
}

async function getCentralEnergyLevel(supabase: ReturnType<typeof createClient>, profileId: string): Promise<number> {
  const { data } = await supabase
    .from('buildings')
    .select('level')
    .eq('profile_id', profileId)
    .eq('slot_id', CENTRAL_ENERGY_SLOT_ID)
    .maybeSingle();
  return data?.level ?? 0;
}

// Web email/password auth handled server-side so the browser client needs no keys
async function handleWebAuthRequest(req: Request, corsHeaders: Record<string, string>): Promise<Response> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? serviceKey;

  const jsonResp = (status: number, body: Record<string, unknown>) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {
    const action = new URL(req.url).pathname.split('/').pop();
    const { email, password, refreshToken } = await req.json().catch(() => ({}));

    // Token refresh
    if (action === 'web-refresh') {
      if (typeof refreshToken !== 'string' || !refreshToken) return jsonResp(400, { error: 'Missing refresh token' });
      const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': anonKey },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      const data = await res.json();
      if (!res.ok) return jsonResp(401, { error: 'Session expired' });
      return jsonResp(200, { success: true, accessToken: data.access_token, refreshToken: data.refresh_token, email: data.user?.email });
    }

    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      return jsonResp(400, { error: 'Invalid email' });
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 72) {
      return jsonResp(400, { error: 'Password must be 6-72 characters' });
    }

    if (action === 'web-signup') {
      const admin = createClient(supabaseUrl, serviceKey);
      const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error && !error.message?.toLowerCase().includes('already')) {
        return jsonResp(400, { error: error.message || 'Could not create account' });
      }
    }

    const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': anonKey },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      return jsonResp(action === 'web-signup' ? 400 : 401, { error: res.status === 400 ? 'Invalid email or password' : (data.error_description || data.error || 'Authentication failed') });
    }
    return jsonResp(200, { success: true, accessToken: data.access_token, refreshToken: data.refresh_token, email: data.user?.email });
  } catch {
    return jsonResp(500, { error: 'Authentication error' });
  }
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req.headers.get('origin'));

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Web email/password auth (signup + login + refresh) — no Telegram/Bearer needed
    const preAuthPath = new URL(req.url).pathname.split('/').pop();
    if ((preAuthPath === 'web-signup' || preAuthPath === 'web-login' || preAuthPath === 'web-refresh') && req.method === 'POST') {
      return handleWebAuthRequest(req, corsHeaders);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN');

    const initData = req.headers.get('x-telegram-init-data');
    const authHeader = req.headers.get('authorization') || req.headers.get('Authorization');
    
    let telegramUserId: string;
    let telegramUsername: string | null = null;
    let startParam: string | undefined;
    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    if (initData) {
      if (!botToken) {
        return new Response(
          JSON.stringify({ error: 'Server configuration error' }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      const validation = await validateTelegramInitData(initData, botToken);
      if (!validation.valid || !validation.user) {
        return new Response(
          JSON.stringify({ error: 'Invalid Telegram authentication' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      telegramUserId = validation.user.id.toString();
      telegramUsername = validation.user.username || validation.user.first_name || null;
      startParam = validation.startParam;
    } else if (authHeader && authHeader.startsWith('Bearer ')) {
      // Web auth: validate Supabase JWT
      const token = authHeader.replace('Bearer ', '');
      const { data: { user: authUser }, error: authError } = await supabase.auth.getUser(token);
      if (authError || !authUser) {
        return new Response(
          JSON.stringify({ error: 'Invalid session' }),
          { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      // Look up profile by auth_user_id
      const { data: webProfile } = await supabase
        .from('profiles')
        .select('telegram_id, username')
        .eq('auth_user_id', authUser.id)
        .maybeSingle();
      
      if (webProfile) {
        telegramUserId = webProfile.telegram_id;
        telegramUsername = webProfile.username;
      } else {
        // Create new profile for web user
        const webTelegramId = `web_${authUser.id}`;
        const { data: newProfile, error: createErr } = await supabase
          .from('profiles')
          .insert({
            telegram_id: webTelegramId,
            username: authUser.email?.split('@')[0] || 'player',
            referral_code: generateReferralCode(),
            auth_user_id: authUser.id,
          })
          .select('telegram_id, username')
          .single();
        
        if (createErr || !newProfile) {
          return new Response(
            JSON.stringify({ error: 'Failed to create profile' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        telegramUserId = newProfile.telegram_id;
        telegramUsername = newProfile.username;
      }
    } else {
      return new Response(
        JSON.stringify({ error: 'Missing authentication' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    
    const url = new URL(req.url);
    const action = url.pathname.split('/').pop();
    
    switch (action) {
      case 'init-profile': {
        let { data: profile } = await supabase
          .from('profiles')
          .select('*')
          .eq('telegram_id', telegramUserId)
          .maybeSingle();
        
        if (!profile) {
          const { data: newProfile, error: createError } = await supabase
            .from('profiles')
            .insert({
              telegram_id: telegramUserId,
              username: telegramUsername,
              referral_code: generateReferralCode(),
            })
            .select()
            .single();
          
          if (createError) throw createError;
          profile = newProfile;

          // Auto-apply deep link referral on first launch
          if (startParam && profile && !profile.referred_by) {
            const { data: referrer } = await supabase
              .from('profiles')
              .select('id, energy, referral_count')
              .eq('referral_code', startParam)
              .single();
            
            if (referrer && referrer.id !== profile.id) {
              await supabase
                .from('profiles')
                .update({ referred_by: referrer.id, energy: profile.energy + 50 })
                .eq('id', profile.id);
              
              await supabase
                .from('profiles')
                .update({ energy: referrer.energy + 100, referral_count: referrer.referral_count + 1 })
                .eq('id', referrer.id);
              
              profile.energy = profile.energy + 50;
              profile.referred_by = referrer.id;
            }
          }
        }
        
        // Generate referral code if missing
        if (profile && !profile.referral_code) {
          const code = generateReferralCode();
          await supabase
            .from('profiles')
            .update({ referral_code: code })
            .eq('id', profile.id);
          profile.referral_code = code;
        }
        
        // Calculate offline earnings from passive income
        let offlineEarnings = 0;
        if (profile) {
          const lastSeen = new Date(profile.last_seen_at);
          const now = new Date();
          const hoursAway = Math.floor((now.getTime() - lastSeen.getTime()) / (1000 * 60 * 60));
          
          if (hoursAway > 0 && profile.passive_income_level > 0) {
            const passiveRate = UPGRADE_CATALOG.passive_income.values[profile.passive_income_level] || 0;
            offlineEarnings = Math.min(passiveRate * hoursAway, passiveRate * 8); // Cap at 8h
          }
        }

        // Calculate stamina regeneration (with regen_speed upgrade)
        if (profile) {
          const lastUpdate = new Date(profile.last_stamina_update);
          const now = new Date();
          const secondsElapsed = Math.floor((now.getTime() - lastUpdate.getTime()) / 1000);
          const regenRate = UPGRADE_CATALOG.regen_speed.values[profile.regen_speed_level] || 1;
          const centralLevel = await getCentralEnergyLevel(supabase, profile.id);
          const staminaRegen = Math.floor(Math.floor(secondsElapsed / 60) * regenRate * regenBonusMultiplier(centralLevel));
          
          // Get max stamina from upgrade
          const actualMaxStamina = UPGRADE_CATALOG.max_stamina.values[profile.max_stamina_level] || 100;
          const newStamina = Math.min(profile.stamina + staminaRegen, actualMaxStamina);
          
          const updates: Record<string, unknown> = { 
            last_seen_at: now.toISOString(),
            max_stamina: actualMaxStamina,
          };
          
          if (newStamina !== profile.stamina) {
            updates.stamina = newStamina;
            updates.last_stamina_update = now.toISOString();
            profile.stamina = newStamina;
          }
          
          if (offlineEarnings > 0) {
            updates.energy = profile.energy + offlineEarnings;
            profile.energy = profile.energy + offlineEarnings;
          }
          
          profile.max_stamina = actualMaxStamina;
          
          await supabase.from('profiles').update(updates).eq('id', profile.id);
        }
        
        // Get upgrades
        const { data: upgrades } = await supabase
          .from('upgrades')
          .select('upgrade_type, level')
          .eq('profile_id', profile.id);
        
        // Get completed missions
        const { data: completedMissions } = await supabase
          .from('missions_completed')
          .select('*')
          .eq('profile_id', profile.id);

        // Get clan info
        let clanInfo = null;
        if (profile.clan_id) {
          const { data: clan } = await supabase
            .from('clans')
            .select('id, name, member_count, total_energy')
            .eq('id', profile.clan_id)
            .single();
          clanInfo = clan;
        }
        
        return new Response(
          JSON.stringify({ 
            profile, 
            missions: completedMissions || [],
            upgrades: upgrades || [],
            offlineEarnings,
            clan: clanInfo,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'tap': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, stamina, multiplier, multiplier_expires_at, tap_power_level, last_tap_at, total_taps')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // Anti-cheat: Rate limiting
        const now = Date.now();
        const lastTapTime = profile.last_tap_at ? new Date(profile.last_tap_at).getTime() : 0;
        const timeSinceLastTap = now - lastTapTime;
        
        // Block taps faster than 100ms (bot detection)
        if (timeSinceLastTap < 100) {
          return new Response(
            JSON.stringify({ error: 'Rate limited', success: false }),
            { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        if (profile.stamina <= 0) {
          return new Response(
            JSON.stringify({ success: false, message: 'No stamina', energy: profile.energy, stamina: 0 }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // Tap power from upgrade
        const tapPower = UPGRADE_CATALOG.tap_power.values[profile.tap_power_level] || 1;
        
        // Check active multiplier
        let activeMultiplier = 1;
        if (profile.multiplier > 1 && profile.multiplier_expires_at) {
          if (new Date(profile.multiplier_expires_at) > new Date()) {
            activeMultiplier = profile.multiplier;
          } else {
            await supabase
              .from('profiles')
              .update({ multiplier: 1, multiplier_expires_at: null })
              .eq('id', profile.id);
          }
        }
        
        const energyGain = tapPower * activeMultiplier;
        const newEnergy = profile.energy + energyGain;
        const newStamina = profile.stamina - 1;
        
        const { data: updatedProfile, error: updateError } = await supabase
          .from('profiles')
          .update({ 
            energy: newEnergy, 
            stamina: newStamina, 
            last_stamina_update: new Date().toISOString(),
            last_tap_at: new Date().toISOString(),
            total_taps: (profile.total_taps || 0) + 1
          })
          .eq('id', profile.id)
          .eq('stamina', profile.stamina)
          .select('energy, stamina');
        
        if (updateError || !updatedProfile || updatedProfile.length === 0) {
          const { data: currentProfile } = await supabase
            .from('profiles')
            .select('energy, stamina')
            .eq('id', profile.id)
            .single();
          
          return new Response(
            JSON.stringify({ 
              success: false, 
              error: 'Concurrent update detected',
              energy: currentProfile?.energy ?? profile.energy,
              stamina: currentProfile?.stamina ?? profile.stamina
            }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // Check achievements every 5 taps to reduce DB load
        let newAchievements: Awaited<ReturnType<typeof checkAchievements>> = [];
        const tapCount = (profile.total_taps || 0) + 1;
        if (tapCount % 5 === 0) {
          newAchievements = await checkAchievements(supabase, profile.id);
        }

        return new Response(
          JSON.stringify({ 
            success: true, 
            energy: updatedProfile[0].energy, 
            stamina: updatedProfile[0].stamina,
            multiplier: activeMultiplier,
            tapPower,
            newAchievements,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'start-mission': {
        const body = await req.json();
        const { missionId } = body;
        
        if (!missionId || typeof missionId !== 'string') {
          return new Response(
            JSON.stringify({ error: 'Invalid mission ID' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Whitelist mission IDs against server-side catalog
        if (!MISSION_REWARDS[missionId]) {
          return new Response(
            JSON.stringify({ error: 'Unknown mission' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const now = new Date().toISOString();
        
        await supabase
          .from('missions_completed')
          .upsert({
            profile_id: profile.id,
            mission_id: missionId,
            started_at: now,
          }, { onConflict: 'profile_id,mission_id' });
        
        return new Response(
          JSON.stringify({ success: true, startedAt: now }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'claim-mission': {
        const body = await req.json();
        const { missionId } = body;
        
        if (!missionId || typeof missionId !== 'string') {
          return new Response(
            JSON.stringify({ error: 'Invalid request' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // Look up canonical reward server-side; ignore any client-supplied amount
        const reward = MISSION_REWARDS[missionId];
        if (!reward) {
          return new Response(
            JSON.stringify({ error: 'Unknown mission' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const { data: mission } = await supabase
          .from('missions_completed')
          .select('*')
          .eq('profile_id', profile.id)
          .eq('mission_id', missionId)
          .single();
        
        if (!mission) {
          return new Response(
            JSON.stringify({ error: 'Mission not started' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        if (mission.claimed) {
          return new Response(
            JSON.stringify({ error: 'Already claimed' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        if (!mission.completed_at) {
          return new Response(
            JSON.stringify({ error: 'Mission not verified' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const now = new Date().toISOString();
        const newEnergy = profile.energy + reward;
        
        await supabase
          .from('missions_completed')
          .update({ completed_at: now, claimed: true })
          .eq('profile_id', profile.id)
          .eq('mission_id', missionId);
        
        await supabase
          .from('profiles')
          .update({ energy: newEnergy })
          .eq('id', profile.id);
        
        // Check achievements after mission claim
        const newAchievementsMission = await checkAchievements(supabase, profile.id);

        return new Response(
          JSON.stringify({ success: true, energy: newEnergy, reward, newAchievements: newAchievementsMission }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'complete-tutorial': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        await supabase
          .from('profiles')
          .update({ tutorial_completed: true })
          .eq('id', profile.id);
        
        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'sync-stamina': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, stamina, max_stamina, last_stamina_update, regen_speed_level, max_stamina_level')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const lastUpdate = new Date(profile.last_stamina_update);
        const now = new Date();
        const secondsElapsed = Math.floor((now.getTime() - lastUpdate.getTime()) / 1000);
        const regenRate = UPGRADE_CATALOG.regen_speed.values[profile.regen_speed_level] || 1;
        const centralLevel = await getCentralEnergyLevel(supabase, profile.id);
        const staminaRegen = Math.floor(Math.floor(secondsElapsed / 60) * regenRate * regenBonusMultiplier(centralLevel));
        const actualMaxStamina = UPGRADE_CATALOG.max_stamina.values[profile.max_stamina_level] || 100;
        const newStamina = Math.min(profile.stamina + staminaRegen, actualMaxStamina);
        
        if (newStamina !== profile.stamina) {
          await supabase
            .from('profiles')
            .update({ stamina: newStamina, last_stamina_update: now.toISOString(), max_stamina: actualMaxStamina })
            .eq('id', profile.id);
        }
        
        return new Response(
          JSON.stringify({ stamina: newStamina, maxStamina: actualMaxStamina }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get-referral-code': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, referral_code, referral_count, referred_by')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        let code = profile.referral_code;
        if (!code) {
          code = generateReferralCode();
          await supabase
            .from('profiles')
            .update({ referral_code: code })
            .eq('id', profile.id);
        }

        return new Response(
          JSON.stringify({ 
            referralCode: code, 
            referralCount: profile.referral_count,
            hasReferred: !!profile.referred_by,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'apply-referral': {
        const body = await req.json();
        const { referralCode } = body;

        if (!referralCode || typeof referralCode !== 'string' || referralCode.length !== 8) {
          return new Response(
            JSON.stringify({ error: 'Invalid referral code' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: rpcResult, error: rpcErr } = await supabase.rpc('apply_referral_atomic', {
          p_telegram_id: telegramUserId,
          p_referral_code: referralCode,
        });

        if (rpcErr) {
          return new Response(
            JSON.stringify({ error: 'Failed to apply referral' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const refResult = rpcResult as any;
        if (refResult?.error) {
          return new Response(
            JSON.stringify({ error: refResult.error }),
            { status: refResult.status || 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const newAchievementsRef = await checkAchievements(supabase, refResult.profileId);

        return new Response(
          JSON.stringify({ success: true, energyGained: 50, newAchievements: newAchievementsRef }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'claim-daily': {
        const { data: dailyRpc, error: dailyErr } = await supabase.rpc('claim_daily_atomic', {
          p_telegram_id: telegramUserId,
        });

        if (dailyErr) {
          return new Response(
            JSON.stringify({ error: 'Failed to claim daily' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const dailyResult = dailyRpc as any;
        if (dailyResult?.error) {
          return new Response(
            JSON.stringify({ error: dailyResult.error, streak: dailyResult.streak }),
            { status: dailyResult.status || 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const newAchievementsDaily = await checkAchievements(supabase, dailyResult.profileId);

        return new Response(
          JSON.stringify({
            success: true,
            reward: dailyResult.reward,
            streak: dailyResult.streak,
            energy: dailyResult.energy,
            newAchievements: newAchievementsDaily,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'leaderboard': {
        const { data: topUsers } = await supabase
          .from('profiles')
          .select('username, energy, referral_count')
          .order('energy', { ascending: false })
          .limit(50);

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, username')
          .eq('telegram_id', telegramUserId)
          .single();

        let userRank = null;
        if (profile) {
          const { count } = await supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .gt('energy', profile.energy);
          userRank = (count || 0) + 1;
        }

        return new Response(
          JSON.stringify({ leaderboard: topUsers || [], userRank, userEnergy: profile?.energy || 0 }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'buy-multiplier': {
        const body = await req.json();
        const { txHash } = body;

        if (!txHash || typeof txHash !== 'string') {
          return new Response(
            JSON.stringify({ error: 'Missing transaction hash' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, multiplier, multiplier_expires_at')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Block stacking: require previous multiplier to have expired
        if (
          profile.multiplier > 1 &&
          profile.multiplier_expires_at &&
          new Date(profile.multiplier_expires_at) > new Date()
        ) {
          return new Response(
            JSON.stringify({ error: 'Multiplier already active' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: existingClaim } = await supabase
          .from('energy_pack_purchases')
          .select('id')
          .eq('tx_hash', txHash)
          .maybeSingle();

        if (existingClaim) {
          return new Response(
            JSON.stringify({ error: 'Transaction already claimed' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const paid = await transactionPaysDao(txHash, Math.floor(parseFloat(MULTIPLIER_PACK_CATALOG.priceTon) * 1e9));
        if (!paid) {
          return new Response(
            JSON.stringify({ error: 'Transaction does not match expected payment' }),
            { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Unique tx_hash constraint makes the payment single-use even under concurrent requests
        const { error: purchaseError } = await supabase
          .from('energy_pack_purchases')
          .insert({
            profile_id: profile.id,
            pack_id: 'boost_2x',
            tx_hash: txHash,
            stamina_granted: 0,
          });

        if (purchaseError) {
          if (purchaseError.code === '23505') {
            return new Response(
              JSON.stringify({ error: 'Transaction already claimed' }),
              { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
          throw purchaseError;
        }

        const expiresAt = new Date(Date.now() + MULTIPLIER_PACK_CATALOG.durationHours * 60 * 60 * 1000).toISOString();

        await supabase
          .from('profiles')
          .update({ multiplier: MULTIPLIER_PACK_CATALOG.multiplier, multiplier_expires_at: expiresAt })
          .eq('id', profile.id);

        return new Response(
          JSON.stringify({ success: true, multiplier: MULTIPLIER_PACK_CATALOG.multiplier, expiresAt }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // ---- NEW ENDPOINTS ----

      case 'get-upgrades': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, tap_power_level, passive_income_level, max_stamina_level, regen_speed_level')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const upgradeInfo = Object.entries(UPGRADE_CATALOG).map(([type, catalog]) => {
          const levelKey = `${type}_level` as keyof typeof profile;
          const currentLevel = (profile[levelKey] as number) || 0;
          const nextCost = currentLevel < catalog.maxLevel ? catalog.costs[currentLevel] : null;
          const currentValue = catalog.values[currentLevel];
          const nextValue = currentLevel < catalog.maxLevel ? catalog.values[currentLevel + 1] : null;
          
          return {
            type,
            currentLevel,
            maxLevel: catalog.maxLevel,
            currentValue,
            nextValue,
            nextCost,
            canAfford: nextCost !== null && profile.energy >= nextCost,
          };
        });

        return new Response(
          JSON.stringify({ upgrades: upgradeInfo, energy: profile.energy }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'buy-upgrade': {
        const body = await req.json();
        const { upgradeType } = body;

        if (!upgradeType || !UPGRADE_CATALOG[upgradeType]) {
          return new Response(
            JSON.stringify({ error: 'Invalid upgrade type' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const catalog = UPGRADE_CATALOG[upgradeType];
        const levelColumn = `${upgradeType}_level`;

        const { data: profile } = await supabase
          .from('profiles')
          .select(`id, energy, ${levelColumn}`)
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const currentLevel = (profile as Record<string, unknown>)[levelColumn] as number || 0;
        
        if (currentLevel >= catalog.maxLevel) {
          return new Response(
            JSON.stringify({ error: 'Max level reached' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const cost = catalog.costs[currentLevel];
        if (profile.energy < cost) {
          return new Response(
            JSON.stringify({ error: 'Not enough energy', required: cost, current: profile.energy }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const newLevel = currentLevel + 1;
        const newEnergy = profile.energy - cost;

        // Update profile level + energy
        const updateData: Record<string, unknown> = { 
          energy: newEnergy, 
          [levelColumn]: newLevel 
        };
        
        // If upgrading max_stamina, also update the max_stamina column
        if (upgradeType === 'max_stamina') {
          updateData.max_stamina = catalog.values[newLevel];
        }

        await supabase
          .from('profiles')
          .update(updateData)
          .eq('id', profile.id);

        // Upsert upgrade record
        await supabase
          .from('upgrades')
          .upsert({
            profile_id: profile.id,
            upgrade_type: upgradeType,
            level: newLevel,
            purchased_at: new Date().toISOString(),
          }, { onConflict: 'profile_id,upgrade_type' });

        const newAchievementsUpgrade = await checkAchievements(supabase, profile.id);

        return new Response(
          JSON.stringify({ 
            success: true, 
            newLevel, 
            newValue: catalog.values[newLevel],
            energy: newEnergy,
            upgradeType,
            newAchievements: newAchievementsUpgrade,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get-buildings': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: owned, error: ownedError } = await supabase
          .from('buildings')
          .select('slot_id, level')
          .eq('profile_id', profile.id);

        if (ownedError) {
          return new Response(
            JSON.stringify({ error: 'Could not load buildings' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const levelBySlot = new Map((owned || []).map(b => [b.slot_id as number, b.level as number]));
        const buildings = BUILDING_SLOT_IDS.map(slotId => {
          const meta = BUILDING_CATALOG[slotId];
          const level = levelBySlot.get(slotId) ?? 0;
          const maxLevel = meta.costs.length;
          return {
            slotId,
            type: meta.type,
            name: meta.name,
            icon: meta.icon,
            level,
            maxLevel,
            nextCost: level < maxLevel ? meta.costs[level] : null,
          };
        });

        return new Response(
          JSON.stringify({ buildings, energy: profile.energy }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'buy-building': {
        const body = await req.json();
        const slotId = Number(body.slotId);

        if (!BUILDING_SLOT_IDS.includes(slotId as BuildingSlotId)) {
          return new Response(
            JSON.stringify({ error: 'Invalid building slot' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const meta = BUILDING_CATALOG[slotId as BuildingSlotId];

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: existing } = await supabase
          .from('buildings')
          .select('id, level')
          .eq('profile_id', profile.id)
          .eq('slot_id', slotId)
          .maybeSingle();

        const currentLevel = existing?.level ?? 0;
        if (currentLevel >= meta.costs.length) {
          return new Response(
            JSON.stringify({ error: 'Max level reached' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const cost = meta.costs[currentLevel];
        if (profile.energy < cost) {
          return new Response(
            JSON.stringify({ error: 'Not enough energy', required: cost, current: profile.energy }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: charged } = await supabase
          .from('profiles')
          .update({ energy: profile.energy - cost })
          .eq('id', profile.id)
          .eq('energy', profile.energy)
          .select('energy')
          .maybeSingle();

        if (!charged) {
          return new Response(
            JSON.stringify({ error: 'Energy changed, please try again' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const newLevel = currentLevel + 1;
        const writeResult = existing
          ? await supabase.from('buildings').update({ level: newLevel }).eq('id', existing.id)
          : await supabase.from('buildings').insert({
              profile_id: profile.id,
              slot_id: slotId,
              building_type: meta.type,
              level: 1,
            });

        if (writeResult.error) {
          await supabase
            .from('profiles')
            .update({ energy: charged.energy + cost })
            .eq('id', profile.id);
          return new Response(
            JSON.stringify({ error: 'Could not save building' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({ success: true, slotId, newLevel, energy: charged.energy }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'arena-battle': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: arena } = await supabase
          .from('buildings')
          .select('level')
          .eq('profile_id', profile.id)
          .eq('slot_id', 5)
          .maybeSingle();

        if (!arena) {
          return new Response(
            JSON.stringify({ error: 'Build the Arena first' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const startOfDay = new Date();
        startOfDay.setUTCHours(0, 0, 0, 0);
        const { count: battlesToday } = await supabase
          .from('arena_battles')
          .select('id', { count: 'exact', head: true })
          .eq('profile_id', profile.id)
          .gte('created_at', startOfDay.toISOString());

        if ((battlesToday ?? 0) >= ARENA_DAILY_BATTLE_LIMIT) {
          return new Response(
            JSON.stringify({ error: 'Daily battle limit reached' }),
            { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: supportBuildings } = await supabase
          .from('buildings')
          .select('slot_id, level')
          .eq('profile_id', profile.id)
          .in('slot_id', [CARD_HANGAR_SLOT_ID, COLOSSEUM_SLOT_ID]);
        const supportLevels = new Map((supportBuildings || []).map(building => [building.slot_id, building.level]));
        const playerDeck = starterDeck(supportLevels.get(CARD_HANGAR_SLOT_ID) ?? 0);
        const botDeck = pickBotDeck();
        const { won, log } = simulateBattle(playerDeck, botDeck);
        const coliseumLevel = supportLevels.get(COLOSSEUM_SLOT_ID) ?? 0;
        const reward = won ? Math.floor(200 * arena.level * (1 + coliseumLevel * 0.25)) : 25;

        const { data: credited } = await supabase
          .from('profiles')
          .update({ energy: profile.energy + reward })
          .eq('id', profile.id)
          .eq('energy', profile.energy)
          .select('energy')
          .maybeSingle();

        if (!credited) {
          return new Response(
            JSON.stringify({ error: 'Energy changed, please try again' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        await supabase.from('arena_battles').insert({
          profile_id: profile.id,
          won,
          energy_reward: reward,
        });

        return new Response(
          JSON.stringify({
            won,
            reward,
            energy: credited.energy,
            log,
            playerDeck: playerDeck.map(c => c.name),
            botDeck: botDeck.map(c => c.name),
            battlesLeft: ARENA_DAILY_BATTLE_LIMIT - (battlesToday ?? 0) - 1,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'create-clan': {
        const body = await req.json();
        const { name } = body;

        if (!name || typeof name !== 'string' || name.length < 3 || name.length > 20) {
          return new Response(
            JSON.stringify({ error: 'Clan name must be 3-20 characters' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, clan_id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        if (profile.clan_id) {
          return new Response(
            JSON.stringify({ error: 'Already in a clan' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Cost to create clan: 500 energy
        if (profile.energy < 500) {
          return new Response(
            JSON.stringify({ error: 'Need 500 energy to create a clan' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: clan, error: clanError } = await supabase
          .from('clans')
          .insert({ name, created_by: profile.id, total_energy: 0 })
          .select()
          .single();

        if (clanError) {
          if (clanError.code === '23505') {
            return new Response(
              JSON.stringify({ error: 'Clan name already taken' }),
              { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
          throw clanError;
        }

        await supabase
          .from('clan_members')
          .insert({ profile_id: profile.id, clan_id: clan.id, role: 'leader' });

        await supabase
          .from('profiles')
          .update({ clan_id: clan.id, energy: profile.energy - 500 })
          .eq('id', profile.id);

        return new Response(
          JSON.stringify({ success: true, clan, energy: profile.energy - 500 }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'join-clan': {
        const body = await req.json();
        const { clanId } = body;

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, clan_id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        if (profile.clan_id) {
          return new Response(
            JSON.stringify({ error: 'Already in a clan' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: clan } = await supabase
          .from('clans')
          .select('id, member_count, total_energy')
          .eq('id', clanId)
          .single();

        if (!clan) {
          return new Response(
            JSON.stringify({ error: 'Clan not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        await supabase
          .from('clan_members')
          .insert({ profile_id: profile.id, clan_id: clan.id });

        await supabase
          .from('clans')
          .update({ member_count: clan.member_count + 1, total_energy: clan.total_energy + profile.energy })
          .eq('id', clan.id);

        await supabase
          .from('profiles')
          .update({ clan_id: clan.id })
          .eq('id', profile.id);

        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'leave-clan': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, clan_id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile || !profile.clan_id) {
          return new Response(
            JSON.stringify({ error: 'Not in a clan' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        await supabase
          .from('clan_members')
          .delete()
          .eq('profile_id', profile.id)
          .eq('clan_id', profile.clan_id);

        const { data: clan } = await supabase
          .from('clans')
          .select('member_count, total_energy')
          .eq('id', profile.clan_id)
          .single();

        if (clan) {
          await supabase
            .from('clans')
            .update({ member_count: Math.max(0, clan.member_count - 1), total_energy: Math.max(0, clan.total_energy - profile.energy) })
            .eq('id', profile.clan_id);
        }

        await supabase
          .from('profiles')
          .update({ clan_id: null })
          .eq('id', profile.id);

        return new Response(
          JSON.stringify({ success: true }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'clan-leaderboard': {
        const { data: clans } = await supabase
          .from('clans')
          .select('id, name, member_count, total_energy')
          .order('total_energy', { ascending: false })
          .limit(50);

        return new Response(
          JSON.stringify({ clans: clans || [] }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'check-daily-combo': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const today = new Date().toISOString().split('T')[0];
        
        let { data: combo } = await supabase
          .from('daily_combos')
          .select('*')
          .eq('date', today)
          .maybeSingle();

        // Auto-generate daily combo if none exists
        if (!combo) {
          const types = Object.keys(UPGRADE_CATALOG);
          const shuffled = types.sort(() => Math.random() - 0.5);
          const todayCombo = shuffled.slice(0, 3);

          const { data: newCombo } = await supabase
            .from('daily_combos')
            .insert({ date: today, combo: todayCombo })
            .select()
            .single();
          combo = newCombo;
        }

        if (!combo) {
          return new Response(
            JSON.stringify({ error: 'Failed to get combo' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Check if user already claimed
        const claimedBy = (combo.claimed_by as string[]) || [];
        const alreadyClaimed = claimedBy.includes(profile.id);

        // Get user's upgrades purchased today
        const { data: todayUpgrades } = await supabase
          .from('upgrades')
          .select('upgrade_type')
          .eq('profile_id', profile.id)
          .gte('purchased_at', `${today}T00:00:00Z`);

        const purchasedTypes = (todayUpgrades || []).map(u => u.upgrade_type);
        const comboTypes = combo.combo as string[];
        const matched = comboTypes.filter(t => purchasedTypes.includes(t));
        const couldComplete = matched.length === 3 && !alreadyClaimed;
        let actuallyClaimed = false;

        // Atomic auto-claim if complete
        if (couldComplete) {
          const { data: claimRpc } = await supabase.rpc('claim_daily_combo_atomic', {
            p_profile_id: profile.id,
            p_date: today,
          });
          actuallyClaimed = (claimRpc as any)?.claimed === true;
        }

        return new Response(
          JSON.stringify({
            combo: comboTypes,
            matched,
            isComplete: actuallyClaimed,
            alreadyClaimed: alreadyClaimed || (couldComplete && !actuallyClaimed),
            reward: actuallyClaimed ? 1000 : 0,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'verify-mission': {
        const body = await req.json();
        const { missionId, verifyType } = body;

        if (!missionId || !verifyType) {
          return new Response(
            JSON.stringify({ error: 'Invalid request' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        if (verifyType === 'telegram_channel') {
          // Map mission IDs to chat IDs
          const channelMap: Record<string, string> = {
            'tg_channel': '@AlienFlow',
            'tg_group': '@AlienFlowChat',
          };
          
          const chatId = channelMap[missionId];
          if (!chatId) {
            return new Response(
              JSON.stringify({ verified: false, error: 'Unknown channel' }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          try {
            const tgResponse = await fetch(
              `https://api.telegram.org/bot${botToken}/getChatMember?chat_id=${encodeURIComponent(chatId)}&user_id=${telegramUserId}`
            );
            const tgData = await tgResponse.json();

            if (tgData.ok) {
              const status = tgData.result?.status;
              const isMember = ['member', 'administrator', 'creator'].includes(status);
              
              if (isMember) {
                // Auto-complete the mission
                const now = new Date().toISOString();
                await supabase
                  .from('missions_completed')
                  .update({ completed_at: now })
                  .eq('profile_id', profile.id)
                  .eq('mission_id', missionId);

                return new Response(
                  JSON.stringify({ verified: true }),
                  { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                );
              } else {
                return new Response(
                  JSON.stringify({ verified: false, error: 'No eres miembro del canal. Únete primero.' }),
                  { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                );
              }
            } else {
              console.error('Telegram API error:', tgData.description);
              return new Response(
                JSON.stringify({ verified: false, error: 'Error al verificar. Inténtalo de nuevo.' }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              );
            }
          } catch (err) {
            console.error('Telegram verify error:', err);
            return new Response(
              JSON.stringify({ verified: false, error: 'Error de conexión' }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
        }

        if (verifyType === 'x_follow') {
          // X verification requires API keys - not yet configured
          // Fall through to time-based verification
          return new Response(
            JSON.stringify({ verified: false, error: 'Verificación de X próximamente.' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        return new Response(
          JSON.stringify({ verified: false, error: 'Unknown verify type' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'spin-wheel': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, last_free_spin, total_spins, multiplier, multiplier_expires_at')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Check free spin eligibility
        const now = new Date();
        const lastSpin = profile.last_free_spin ? new Date(profile.last_free_spin) : null;
        const canSpinFree = !lastSpin || (now.getTime() - lastSpin.getTime()) > 24 * 60 * 60 * 1000;

        if (!canSpinFree) {
          return new Response(
            JSON.stringify({ error: 'No free spin available', canSpinFree: false }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Weighted random prize selection
        const PRIZES = [
          { label: '10', value: 10, type: 'energy', weight: 25 },
          { label: '25', value: 25, type: 'energy', weight: 20 },
          { label: '50', value: 50, type: 'energy', weight: 15 },
          { label: '100', value: 100, type: 'energy', weight: 12 },
          { label: '250', value: 250, type: 'energy', weight: 8 },
          { label: '2×', value: 2, type: 'boost', weight: 5 },
          { label: '500', value: 500, type: 'energy', weight: 4 },
          { label: '💀', value: 0, type: 'empty', weight: 11 },
        ];

        const totalWeight = PRIZES.reduce((sum, p) => sum + p.weight, 0);
        let random = Math.random() * totalWeight;
        let selectedPrize = PRIZES[0];
        
        for (const prize of PRIZES) {
          random -= prize.weight;
          if (random <= 0) {
            selectedPrize = prize;
            break;
          }
        }

        // Apply prize
        const updates: Record<string, unknown> = {
          last_free_spin: now.toISOString(),
          total_spins: (profile.total_spins || 0) + 1,
        };

        if (selectedPrize.type === 'energy') {
          updates.energy = profile.energy + selectedPrize.value;
        } else if (selectedPrize.type === 'boost') {
          updates.multiplier = 2;
          updates.multiplier_expires_at = new Date(now.getTime() + 60 * 60 * 1000).toISOString(); // 1h
        }

        await supabase.from('profiles').update(updates).eq('id', profile.id);

        const spinAchievements = await checkAchievements(supabase, profile.id);

        return new Response(
          JSON.stringify({
            success: true,
            prize: selectedPrize,
            canSpinFree: false,
            newEnergy: selectedPrize.type === 'energy' ? profile.energy + selectedPrize.value : profile.energy,
            newAchievements: spinAchievements,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get-wheel-status': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('last_free_spin, total_spins')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const now = new Date();
        const lastSpin = profile.last_free_spin ? new Date(profile.last_free_spin) : null;
        const canSpinFree = !lastSpin || (now.getTime() - lastSpin.getTime()) > 24 * 60 * 60 * 1000;

        return new Response(
          JSON.stringify({ canSpinFree, totalSpins: profile.total_spins || 0 }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get-friends': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: friends } = await supabase
          .from('profiles')
          .select('username, energy, last_seen_at')
          .eq('referred_by', profile.id)
          .order('energy', { ascending: false })
          .limit(50);

        return new Response(
          JSON.stringify({ friends: friends || [] }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get-achievements': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, referral_count, daily_streak, clan_id, total_spins, tap_power_level, passive_income_level, max_stamina_level, regen_speed_level')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: userAchievements } = await supabase
          .from('achievements')
          .select('achievement_id, unlocked_at, claimed')
          .eq('profile_id', profile.id);

        const userAchMap = new Map((userAchievements || []).map((a: { achievement_id: string; unlocked_at: string; claimed: boolean }) => [a.achievement_id, a]));

        const { count: missionsCount } = await supabase
          .from('missions_completed')
          .select('id', { count: 'exact', head: true })
          .eq('profile_id', profile.id)
          .eq('claimed', true);

        const progressMap: Record<string, { current: number; target: number }> = {
          first_tap: { current: Math.min(profile.energy > 0 ? 1 : 0, 1), target: 1 },
          energy_1k: { current: Math.min(profile.energy, 1000), target: 1000 },
          energy_10k: { current: Math.min(profile.energy, 10000), target: 10000 },
          energy_100k: { current: Math.min(profile.energy, 100000), target: 100000 },
          first_referral: { current: Math.min(profile.referral_count, 1), target: 1 },
          referrals_5: { current: Math.min(profile.referral_count, 5), target: 5 },
          referrals_25: { current: Math.min(profile.referral_count, 25), target: 25 },
          streak_7: { current: Math.min(profile.daily_streak, 7), target: 7 },
          streak_30: { current: Math.min(profile.daily_streak, 30), target: 30 },
          max_upgrade: { current: Math.min(Math.max(profile.tap_power_level, profile.passive_income_level, profile.max_stamina_level, profile.regen_speed_level), 5), target: 5 },
          join_clan: { current: profile.clan_id ? 1 : 0, target: 1 },
          spin_10: { current: Math.min(profile.total_spins || 0, 10), target: 10 },
          all_missions: { current: Math.min(missionsCount || 0, TOTAL_MISSIONS_COUNT), target: TOTAL_MISSIONS_COUNT },
        };

        const achievements = ACHIEVEMENT_CATALOG.map(a => {
          const ua = userAchMap.get(a.id) as { unlocked_at: string; claimed: boolean } | undefined;
          const progress = progressMap[a.id] || { current: 0, target: 1 };
          return {
            ...a,
            unlocked: !!ua,
            unlockedAt: ua?.unlocked_at || null,
            claimed: ua?.claimed || false,
            progress: progress.current,
            target: progress.target,
          };
        });

        const unlockedCount = achievements.filter(a => a.unlocked).length;

        return new Response(
          JSON.stringify({ achievements, unlockedCount, totalCount: ACHIEVEMENT_CATALOG.length }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'claim-achievement': {
        const body = await req.json();
        const { achievementId } = body;

        if (!achievementId || typeof achievementId !== 'string') {
          return new Response(
            JSON.stringify({ error: 'Invalid achievement ID' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const catalogEntry = ACHIEVEMENT_CATALOG.find(a => a.id === achievementId);
        if (!catalogEntry) {
          return new Response(
            JSON.stringify({ error: 'Unknown achievement' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: achievement } = await supabase
          .from('achievements')
          .select('id, claimed')
          .eq('profile_id', profile.id)
          .eq('achievement_id', achievementId)
          .single();

        if (!achievement) {
          return new Response(
            JSON.stringify({ error: 'Achievement not unlocked' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        if (achievement.claimed) {
          return new Response(
            JSON.stringify({ error: 'Already claimed' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const newEnergy = profile.energy + catalogEntry.reward;

        await supabase
          .from('achievements')
          .update({ claimed: true })
          .eq('id', achievement.id);

        await supabase
          .from('profiles')
          .update({ energy: newEnergy })
          .eq('id', profile.id);

        return new Response(
          JSON.stringify({ success: true, energy: newEnergy, reward: catalogEntry.reward }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'submit-minigame-score': {
        const body = await req.json();
        const { gameId, score } = body;
        
        if (!gameId || !MINIGAME_CATALOG[gameId] || typeof score !== 'number' || score < 0) {
          return new Response(
            JSON.stringify({ error: 'Invalid minigame request' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const catalog = MINIGAME_CATALOG[gameId];
        
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        // Get or create score record
        const { data: existingScore } = await supabase
          .from('minigame_scores')
          .select('id, high_score, total_plays, last_played_at')
          .eq('profile_id', profile.id)
          .eq('game_id', gameId)
          .maybeSingle();
        
        const now = new Date();
        
        // Daily play limit: check if last play was today and count plays today
        if (existingScore) {
          const lastPlay = new Date(existingScore.last_played_at);
          const isSameDay = lastPlay.toDateString() === now.toDateString();
          
          if (isSameDay && existingScore.total_plays >= catalog.dailyPlayLimit) {
            return new Response(
              JSON.stringify({ error: `Daily play limit reached (${catalog.dailyPlayLimit} plays/day)`, playsToday: existingScore.total_plays }),
              { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
        }
        
        const { data: laboratory } = await supabase
          .from('buildings')
          .select('level')
          .eq('profile_id', profile.id)
          .eq('slot_id', LABORATORY_SLOT_ID)
          .maybeSingle();

        // Calculate reward (capped)
        const labBonus = minigameBonusMultiplier(laboratory?.level ?? 0);
        const reward = Math.min(Math.floor(score * catalog.rewardPerPoint * labBonus), catalog.maxReward);
        const isHighScore = !existingScore || score > existingScore.high_score;
        const newHighScore = isHighScore ? score : existingScore!.high_score;
        
        // Reset play count at start of new day, increment otherwise
        const isSameDayAsLast = existingScore && new Date(existingScore.last_played_at).toDateString() === now.toDateString();
        const newTotalPlays = isSameDayAsLast ? (existingScore!.total_plays || 0) + 1 : 1;
        const newEnergy = profile.energy + reward;
        
        if (existingScore) {
          await supabase
            .from('minigame_scores')
            .update({
              high_score: newHighScore,
              total_plays: newTotalPlays,
              last_played_at: now.toISOString(),
            })
            .eq('id', existingScore.id);
        } else {
          await supabase
            .from('minigame_scores')
            .insert({
              profile_id: profile.id,
              game_id: gameId,
              high_score: newHighScore,
              total_plays: newTotalPlays,
              last_played_at: now.toISOString(),
            });
        }
        
        // Grant energy reward
        if (reward > 0) {
          await supabase
            .from('profiles')
            .update({ energy: newEnergy })
            .eq('id', profile.id);
        }

        const minigameAchievements = await checkAchievements(supabase, profile.id);

        return new Response(
          JSON.stringify({
            success: true,
            reward,
            energy: newEnergy,
            isHighScore,
            highScore: newHighScore,
            newAchievements: minigameAchievements,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'get-minigame-scores': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id')
          .eq('telegram_id', telegramUserId)
          .single();
        
        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        
        const { data: scores } = await supabase
          .from('minigame_scores')
          .select('game_id, high_score, total_plays, last_played_at')
          .eq('profile_id', profile.id);
        
        return new Response(
          JSON.stringify({ scores: scores || [] }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'verify-payment': {
        const body = await req.json();
        const { txHash, expectedAmount, expectedAddress } = body;

        if (!txHash || !expectedAmount) {
          return new Response(
            JSON.stringify({ error: 'Missing transaction hash or amount' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('id, energy, stamina')
            .eq('telegram_id', telegramUserId)
            .single();

          if (!profile) {
            return new Response(
              JSON.stringify({ error: 'Profile not found' }),
              { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          // Check if this tx was already claimed
          const { data: existingClaim } = await supabase
            .from('energy_pack_purchases')
            .select('id')
            .eq('tx_hash', txHash)
            .eq('profile_id', profile.id)
            .maybeSingle();

          if (existingClaim) {
            return new Response(
              JSON.stringify({ error: 'Transaction already claimed' }),
              { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          // Verify transaction on TON blockchain via public API
          const tonApiUrl = `https://tonapi.io/v2/blockchain/transactions/${txHash}`;
          const tonResponse = await fetch(tonApiUrl, {
            headers: { 'Accept': 'application/json' },
          });

          if (!tonResponse.ok) {
            return new Response(
              JSON.stringify({ error: 'Transaction not found on blockchain', verified: false }),
              { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          const txData = await tonResponse.json();

          // Verify the transaction message
          const messages = txData?.out_messages || [];
          const validMessage = messages.find((msg: any) => {
            if (!msg) return false;
            const msgAmount = parseInt(msg.value || '0', 10);
            const expectedNano = Math.floor(parseFloat(expectedAmount) * 1e9);
            const msgAddr = msg.destination?.address || msg.recipient?.address;
            return msgAmount >= expectedNano && expectedAddress &&
                   (msgAddr === expectedAddress ||
                    msgAddr === DAO_WALLET_ADDRESS ||
                    expectedAddress === DAO_WALLET_ADDRESS);
          });

          if (!validMessage) {
            return new Response(
              JSON.stringify({ error: 'Transaction does not match expected payment', verified: false }),
              { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }

          // Transaction verified — record it and return success
          // The actual energy/stamina grant is handled by apply-energy-pack
          return new Response(
            JSON.stringify({ verified: true, txHash }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        } catch (verifyError) {
          console.error('Payment verification error:', verifyError instanceof Error ? verifyError.message : 'Unknown');
          return new Response(
            JSON.stringify({ error: 'Verification service unavailable', verified: false }),
            { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }

      case 'apply-energy-pack': {
        const body = await req.json();
        const { packId, txHash } = body;

        if (!packId || !txHash) {
          return new Response(
            JSON.stringify({ error: 'Missing pack ID or transaction hash' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const pack = ENERGY_PACK_CATALOG[packId];
        if (!pack) {
          return new Response(
            JSON.stringify({ error: 'Invalid pack ID' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, stamina, max_stamina')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Check if this tx was already claimed
        const { data: existingClaim } = await supabase
          .from('energy_pack_purchases')
          .select('id')
          .eq('tx_hash', txHash)
          .maybeSingle();

        if (existingClaim) {
          return new Response(
            JSON.stringify({ error: 'Transaction already claimed' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Verify transaction on TON blockchain
        const expectedNano = Math.floor(parseFloat(pack.priceTon) * 1e9);
        if (!(await transactionPaysDao(txHash, expectedNano))) {
          return new Response(
            JSON.stringify({ error: 'Transaction does not match expected payment' }),
            { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Transaction verified — grant stamina
        const newStamina = Math.min(profile.stamina + pack.staminaGain, profile.max_stamina || 999999);

        await supabase
          .from('energy_pack_purchases')
          .insert({
            profile_id: profile.id,
            pack_id: packId,
            tx_hash: txHash,
            stamina_granted: pack.staminaGain,
          });

        await supabase
          .from('profiles')
          .update({ stamina: newStamina, last_stamina_update: new Date().toISOString() })
          .eq('id', profile.id);

        return new Response(
          JSON.stringify({
            success: true,
            stamina: newStamina,
            staminaGain: pack.staminaGain,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      case 'claim-ad-reward': {
        const body = await req.json();
        const { adType } = body;

        if (!adType || !['daily_bonus', 'minigame_double', 'satoshis_reward'].includes(adType)) {
          return new Response(
            JSON.stringify({ error: 'Invalid ad type' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, satoshis_balance')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Check cooldown: 1 claim per ad_type per 30 minutes
        const cooldownMs = 30 * 60 * 1000;
        const { data: recentClaim } = await supabase
          .from('ad_reward_claims')
          .select('claimed_at')
          .eq('profile_id', profile.id)
          .eq('ad_type', adType)
          .order('claimed_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (recentClaim) {
          const elapsed = Date.now() - new Date(recentClaim.claimed_at).getTime();
          if (elapsed < cooldownMs) {
            const remainingMin = Math.ceil((cooldownMs - elapsed) / 60000);
            return new Response(
              JSON.stringify({ error: `Cooldown active. Try again in ${remainingMin} min.`, cooldownRemaining: remainingMin }),
              { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
        }

        // Grant reward based on ad type
        let energyReward = 0;
        let satsReward = 0;

        if (adType === 'daily_bonus') {
          energyReward = 50;
          satsReward = 5;
        } else if (adType === 'minigame_double') {
          energyReward = 30;
          satsReward = 3;
        } else if (adType === 'satoshis_reward') {
          energyReward = 10;
          satsReward = 15;
        }

        const newEnergy = profile.energy + energyReward;
        const newSats = (profile.satoshis_balance || 0) + satsReward;

        await supabase.from('ad_reward_claims').insert({
          profile_id: profile.id,
          ad_type: adType,
        });

        await supabase.from('satoshis_ledger').insert({
          profile_id: profile.id,
          amount_sats: satsReward,
          source: 'ad_reward',
          reference: adType,
        });

        await supabase
          .from('profiles')
          .update({ energy: newEnergy, satoshis_balance: newSats })
          .eq('id', profile.id);

        const adAchievements = await checkAchievements(supabase, profile.id);

        return new Response(
          JSON.stringify({
            success: true,
            energyReward,
            satsReward,
            energy: newEnergy,
            satoshisBalance: newSats,
            newAchievements: adAchievements,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get-satoshis-balance': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, satoshis_balance')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: ledger } = await supabase
          .from('satoshis_ledger')
          .select('amount_sats, source, reference, created_at')
          .eq('profile_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(20);

        return new Response(
          JSON.stringify({ balance: profile.satoshis_balance || 0, ledger: ledger || [] }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'withdraw-satoshis': {
        const body = await req.json();
        const { lightningAddress, amount } = body;

        if (!lightningAddress || typeof amount !== 'number' || amount < 100) {
          return new Response(
            JSON.stringify({ error: 'Minimum withdrawal is 100 sats' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, satoshis_balance')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        if ((profile.satoshis_balance || 0) < amount) {
          return new Response(
            JSON.stringify({ error: 'Insufficient satoshis balance' }),
            { status: 402, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Deduct balance and record withdrawal (pending manual/payout processing)
        const newBalance = (profile.satoshis_balance || 0) - amount;

        await supabase.from('satoshis_ledger').insert({
          profile_id: profile.id,
          amount_sats: -amount,
          source: 'withdrawal',
          reference: lightningAddress,
        });

        await supabase
          .from('profiles')
          .update({ satoshis_balance: newBalance })
          .eq('id', profile.id);

        return new Response(
          JSON.stringify({ success: true, balance: newBalance, requestedAmount: amount, lightningAddress }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // ---- NEW: GAMES HUB ENDPOINTS ----

      case 'get-game-resources': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Ensure game_resources row exists
        const { data: resources } = await supabase
          .from('game_resources')
          .select('minerals, data, influence, last_production_at')
          .eq('profile_id', profile.id)
          .maybeSingle();

        if (!resources) {
          await supabase.from('game_resources').insert({ profile_id: profile.id });
        }

        // Get all buildings for the player
        const { data: buildings } = await supabase
          .from('buildings')
          .select('slot_id, level')
          .eq('profile_id', profile.id);

        const buildingMap = new Map((buildings || []).map((b: { slot_id: number; level: number }) => [b.slot_id, b.level]));

        // Calculate production rates based on buildings
        const surfaceMineLevel = buildingMap.get(SURFACE_MINE_SLOT_ID) ?? 0;
        const undergroundMineLevel = buildingMap.get(UNDERGROUND_MINE_SLOT_ID) ?? 0;
        const refineryLevel = buildingMap.get(REFINERY_SLOT_ID) ?? 0;
        const labLevel = buildingMap.get(LABORATORY_SLOT_ID) ?? 0;

        const energyRate = mineEnergyProductionRate(surfaceMineLevel);
        const mineralsRate = mineralProductionRate(surfaceMineLevel) + mineralProductionRate(undergroundMineLevel) * 2;
        const dataRate = dataProductionRate(labLevel) + Math.floor(refineryLevel * 5);

        // Get minigame scores
        const { data: scores } = await supabase
          .from('minigame_scores')
          .select('game_id, high_score, total_plays, last_played_at')
          .eq('profile_id', profile.id);

        // Build buildings list with full catalog
        const buildingsList = BUILDING_SLOT_IDS.map(slotId => {
          const meta = BUILDING_CATALOG[slotId];
          const level = buildingMap.get(slotId) ?? 0;
          const maxLevel = meta.costs.length;
          const prereq = BUILDING_PREREQUISITES[slotId];
          let unlocked = true;
          if (prereq) {
            unlocked = (buildingMap.get(prereq.slot) ?? 0) >= prereq.level;
          }
          return {
            slotId,
            type: meta.type,
            name: meta.name,
            icon: meta.icon,
            category: meta.category,
            level,
            maxLevel,
            nextCost: level < maxLevel ? meta.costs[level] : null,
            unlocked,
            prereqSlot: prereq?.slot ?? null,
            prereqLevel: prereq?.level ?? null,
          };
        });

        return new Response(
          JSON.stringify({
            energy: profile.energy,
            minerals: resources?.minerals ?? 0,
            data: resources?.data ?? 0,
            influence: resources?.influence ?? 0,
            productionRates: { energy: energyRate, minerals: mineralsRate, data: dataRate },
            buildings: buildingsList,
            minigameScores: scores || [],
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'collect-production': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Get or create resources
        let { data: resources } = await supabase
          .from('game_resources')
          .select('id, minerals, data, influence, last_production_at')
          .eq('profile_id', profile.id)
          .maybeSingle();

        if (!resources) {
          const { data: newRes } = await supabase
            .from('game_resources')
            .insert({ profile_id: profile.id })
            .select('id, minerals, data, influence, last_production_at')
            .single();
          resources = newRes;
        }

        // Get buildings for rate calculation
        const { data: buildings } = await supabase
          .from('buildings')
          .select('slot_id, level')
          .eq('profile_id', profile.id);

        const buildingMap = new Map((buildings || []).map((b: { slot_id: number; level: number }) => [b.slot_id, b.level]));
        const surfaceMineLevel = buildingMap.get(SURFACE_MINE_SLOT_ID) ?? 0;
        const undergroundMineLevel = buildingMap.get(UNDERGROUND_MINE_SLOT_ID) ?? 0;
        const refineryLevel = buildingMap.get(REFINERY_SLOT_ID) ?? 0;
        const labLevel = buildingMap.get(LABORATORY_SLOT_ID) ?? 0;

        const energyRate = mineEnergyProductionRate(surfaceMineLevel);
        const mineralsRate = mineralProductionRate(surfaceMineLevel) + mineralProductionRate(undergroundMineLevel) * 2;
        const dataRate = dataProductionRate(labLevel) + Math.floor(refineryLevel * 5);

        // Calculate elapsed hours (cap at 8 hours)
        const lastProduction = new Date(resources.last_production_at);
        const now = new Date();
        const hoursElapsed = Math.min(Math.floor((now.getTime() - lastProduction.getTime()) / (1000 * 60 * 60)), 8);

        const energyGain = Math.floor(energyRate * hoursElapsed);
        const mineralsGain = Math.floor(mineralsRate * hoursElapsed);
        const dataGain = Math.floor(dataRate * hoursElapsed);

        const newEnergy = profile.energy + energyGain;
        const newMinerals = resources.minerals + mineralsGain;
        const newData = resources.data + dataGain;

        // Update energy on profile
        if (energyGain > 0) {
          await supabase.from('profiles').update({ energy: newEnergy }).eq('id', profile.id);
        }

        // Update resources
        await supabase
          .from('game_resources')
          .update({
            minerals: newMinerals,
            data: newData,
            last_production_at: now.toISOString(),
            updated_at: now.toISOString(),
          })
          .eq('id', resources.id);

        // Record transactions
        if (energyGain > 0) {
          await supabase.from('resource_transactions').insert({
            profile_id: profile.id,
            resource_type: 'energy',
            amount: energyGain,
            source: 'production',
          });
        }
        if (mineralsGain > 0) {
          await supabase.from('resource_transactions').insert({
            profile_id: profile.id,
            resource_type: 'minerals',
            amount: mineralsGain,
            source: 'production',
          });
        }
        if (dataGain > 0) {
          await supabase.from('resource_transactions').insert({
            profile_id: profile.id,
            resource_type: 'data',
            amount: dataGain,
            source: 'production',
          });
        }

        // Update production snapshot
        await supabase.from('production_snapshots').upsert({
          profile_id: profile.id,
          energy_rate: energyRate,
          minerals_rate: mineralsRate,
          data_rate: dataRate,
          last_calculated_at: now.toISOString(),
          updated_at: now.toISOString(),
        }, { onConflict: 'profile_id' });

        return new Response(
          JSON.stringify({
            success: true,
            energyGain,
            mineralsGain,
            dataGain,
            energy: newEnergy,
            minerals: newMinerals,
            data: newData,
            influence: resources.influence,
            hoursElapsed,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'get-games-hub': {
        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: buildings } = await supabase
          .from('buildings')
          .select('slot_id, level')
          .eq('profile_id', profile.id);

        const buildingMap = new Map((buildings || []).map((b: { slot_id: number; level: number }) => [b.slot_id, b.level]));
        const { data: scores } = await supabase
          .from('minigame_scores')
          .select('game_id, high_score, total_plays, last_played_at')
          .eq('profile_id', profile.id);

        const scoreMap = new Map((scores || []).map((s: { game_id: string; high_score: number; total_plays: number; last_played_at: string }) => [s.game_id, s]));

        const now = new Date();
        const games = GAME_CATALOG.map(g => {
          const scoreEntry = scoreMap.get(g.id);
          let playsToday = 0;
          if (scoreEntry) {
            const lastPlay = new Date(scoreEntry.last_played_at);
            if (lastPlay.toDateString() === now.toDateString()) {
              playsToday = scoreEntry.total_plays;
            }
          }
          let unlocked = true;
          if (g.unlockBuilding) {
            unlocked = (buildingMap.get(g.unlockBuilding.slot) ?? 0) >= g.unlockBuilding.level;
          }
          let boostMultiplier = 1;
          if (g.buildingBoost) {
            const level = buildingMap.get(g.buildingBoost.slot) ?? 0;
            boostMultiplier = 1 + g.buildingBoost.boostPerLevel * level;
          }
          return {
            id: g.id,
            category: g.category,
            label: g.label,
            description: g.description,
            icon: g.icon,
            difficulty: g.difficulty,
            rewardResource: g.rewardResource,
            unlocked,
            playsToday,
            dailyPlayLimit: g.dailyPlayLimit,
            highScore: scoreEntry?.high_score ?? 0,
            boostMultiplier: Math.round(boostMultiplier * 100) / 100,
          };
        });

        // Daily goals: play 3 minigames, collect production, upgrade a building
        const { count: todayScores } = await supabase
          .from('minigame_scores')
          .select('id', { count: 'exact', head: true })
          .eq('profile_id', profile.id)
          .gte('last_played_at', new Date(now.toDateString()).toISOString());

        const totalPlaysToday = games.reduce((sum, g) => sum + g.playsToday, 0);
        const dailyGoals = [
          { id: 'play_3_games', label: 'Juega 3 minijuegos', target: 3, progress: Math.min(totalPlaysToday, 3), reward: 'energy' },
          { id: 'play_any_strategy', label: 'Juega un juego de estrategia', target: 1, progress: games.filter(g => g.category === 'strategy' && g.playsToday > 0).length, reward: 'data' },
          { id: 'play_any_mining', label: 'Juega un juego de minería', target: 1, progress: games.filter(g => g.category === 'mining' && g.playsToday > 0).length, reward: 'minerals' },
        ];

        return new Response(
          JSON.stringify({
            games,
            dailyGoals,
            energy: profile.energy,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      case 'shop-purchase': {
        const body = await req.json();
        const { itemId, itemKind, cost } = body;

        const validKinds = ['upgrade', 'tool', 'cosmetic'];
        if (!itemId || typeof itemId !== 'string' || itemId.length > 64 || !validKinds.includes(itemKind)) {
          return new Response(
            JSON.stringify({ error: 'Invalid item' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const costNum = Number(cost);
        if (!Number.isInteger(costNum) || costNum <= 0) {
          return new Response(
            JSON.stringify({ error: 'Invalid cost' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: profile } = await supabase
          .from('profiles')
          .select('id, energy, stamina, max_stamina')
          .eq('telegram_id', telegramUserId)
          .single();

        if (!profile) {
          return new Response(
            JSON.stringify({ error: 'Profile not found' }),
            { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        if (profile.energy < costNum) {
          return new Response(
            JSON.stringify({ error: 'Not enough energy', required: costNum, current: profile.energy }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { data: charged } = await supabase
          .from('profiles')
          .update({ energy: profile.energy - costNum })
          .eq('id', profile.id)
          .eq('energy', profile.energy)
          .select('energy')
          .maybeSingle();

        if (!charged) {
          return new Response(
            JSON.stringify({ error: 'Energy changed, please try again' }),
            { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        const { error: insertError } = await supabase
          .from('shop_purchases')
          .insert({
            profile_id: profile.id,
            item_id: itemId,
            item_kind: itemKind,
            cost: costNum,
          });

        if (insertError) {
          await supabase
            .from('profiles')
            .update({ energy: charged.energy + costNum })
            .eq('id', profile.id);
          return new Response(
            JSON.stringify({ error: 'Could not save purchase' }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Apply item effect server-side: stamina refill restores to max
        let stamina = undefined;
        if (itemId === 'stamina_refill') {
          stamina = profile.max_stamina;
          await supabase
            .from('profiles')
            .update({ stamina: profile.max_stamina, last_stamina_update: new Date().toISOString() })
            .eq('id', profile.id);
        }

        return new Response(
          JSON.stringify({ success: true, energy: charged.energy, itemId, itemKind, stamina }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      default:
        return new Response(
          JSON.stringify({ error: 'Not found' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
  } catch (error) {
    console.error('Game API error:', error instanceof Error ? error.name : 'Unknown');
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
// v2 - web auth + minigames

// deploy bump 3
