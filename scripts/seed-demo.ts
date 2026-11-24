/**
 * SEED DÉMO — données réalistes, entièrement fictives, BASE LOCALE UNIQUEMENT.
 * Usage : npm run seed:demo   (après `supabase db reset`)
 *
 * Crée : 1 fournisseur (admin), 3 détaillants, 20 produits, des livraisons à
 * différents statuts, des ventes hebdomadaires, des ajustements, des logs de rappel.
 * Tout passe par les vraies RPC (create_consignment, post_consignment,
 * cancel_consignment, create_sales_report, create_adjustment), sous l'identité
 * de chaque utilisateur : le ledger reste cohérent et les droits sont exercés.
 */
import dotenv from 'dotenv'
dotenv.config({ path: '.env.local' })
import { createClient, SupabaseClient } from '@supabase/supabase-js'

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!URL_ || !SERVICE || !ANON) throw new Error('Missing Supabase env')
if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(URL_)) {
  throw new Error(`Refusing to seed a non-local Supabase (${URL_}).`)
}

export const DEMO_PASSWORD = 'demo-local-2026'
const admin = createClient(URL_, SERVICE)

const SUPPLIER = { email: 'fournisseur@demo.local' }
const RETAILERS = [
  { name: 'Boutique Le Cèdre', email: 'cedre@demo.local', address: '12 rue des Tanneurs, 69002 Lyon', phone: '04 78 00 00 01' },
  { name: 'Épicerie du Marais', email: 'marais@demo.local', address: '5 rue Vieille-du-Temple, 75004 Paris', phone: '01 42 00 00 02' },
  { name: 'Comptoir Bio Lumière', email: 'lumiere@demo.local', address: '27 cours Julien, 13006 Marseille', phone: '04 91 00 00 03' }
]
const PRODUCTS = [
  'Huile essentielle lavande', 'Huile essentielle menthe poivrée', 'Tisane verveine', 'Tisane camomille', 'Infusion tilleul',
  'Miel de fleurs 250 g', 'Miel de montagne 500 g', 'Confiture abricot', 'Confiture fraise', 'Savon d’Alep',
  'Savon au lait de chèvre', 'Baume à lèvres karité', 'Crème mains amande', 'Bougie cire de soja vanille', 'Bougie cire de soja cèdre',
  'Sel de Guérande 500 g', 'Poivre de Madagascar', 'Herbes de Provence', 'Thé vert sencha', 'Café moulu doux 250 g'
]

async function user(email: string) {
  const { data, error } = await admin.auth.admin.createUser({ email, password: DEMO_PASSWORD, email_confirm: true })
  if (error) throw error
  return data.user
}
async function session(email: string): Promise<SupabaseClient> {
  const c = createClient(URL_!, ANON!)
  const { error } = await c.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
  if (error) throw error
  return c
}
async function ok<T>(p: PromiseLike<{ data: T; error: any }>, label: string): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(`${label}: ${error.message}`)
  return data
}
const day = (offset: number) => {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

async function main() {
  const { count } = await admin.from('retailers').select('id', { count: 'exact', head: true }).eq('name', RETAILERS[0].name)
  if (count) { console.log('Données démo déjà présentes : rien à faire.'); return }

  const sUser = await user(SUPPLIER.email)
  await ok(admin.from('profiles').upsert({ user_id: sUser.id, role: 'admin', retailer_id: null }), 'profile supplier')

  const rets: { id: string; name: string; email: string }[] = []
  for (const r of RETAILERS) {
    const row = await ok(admin.from('retailers').insert({ name: r.name, address: r.address, phone: r.phone, is_active: true }).select('id').single(), 'retailer')
    const u = await user(r.email)
    await ok(admin.from('profiles').upsert({ user_id: u.id, role: 'retailer', retailer_id: (row as any).id }), 'profile retailer')
    rets.push({ id: (row as any).id, name: r.name, email: r.email })
  }

  const prodRows = await ok(admin.from('products').insert(
    PRODUCTS.map((name, i) => ({ sku: `DEMO-${String(i + 1).padStart(2, '0')}`, name, is_active: true }))
  ).select('id, sku').order('sku'), 'products') as { id: string; sku: string }[]
  const pid = (i: number) => prodRows[i].id

  const sup = await session(SUPPLIER.email)
  const items = (idx: number[], qty: number[]) => idx.map((i, k) => ({ product_id: pid(i), qty_delivered: qty[k] }))
  const deliver = async (r: number, delivered: string, note: string, it: ReturnType<typeof items>, post: boolean) => {
    const id = await ok(sup.rpc('create_consignment', { p_retailer_id: rets[r].id, p_delivered_at: delivered, p_note: note, p_items: it }), 'create_consignment') as unknown as string
    if (post) await ok(sup.rpc('post_consignment', { p_consignment_id: id }), 'post_consignment')
    return id
  }

  // --- Tarifs HT (BIZ-03) : prix par défaut + exceptions pour le Marais ----
  const DEFAULT_PRICES = [8.9, 8.9, 4.5, 4.5, 4.2, 6.8, 11.5, 4.9, 4.9, 3.6, 5.2, 4.4, 6.5, 9.9, 9.9, 3.2, 6.9, 2.9, 5.5, 5.9]
  await ok(sup.from('product_prices').insert(DEFAULT_PRICES.map((p, i) => ({ product_id: pid(i), default_price_ht: p }))), 'product_prices')
  await ok(sup.from('retailer_product_prices').insert([
    { retailer_id: rets[1].id, product_id: pid(5), price_ht: 6.2 },
    { retailer_id: rets[1].id, product_id: pid(9), price_ht: 3.2 },
    { retailer_id: rets[1].id, product_id: pid(13), price_ht: 8.9 },
  ]), 'retailer_product_prices')

  // --- Ventes hebdomadaires (par le détaillant, via RPC) -------------------
  const sell = async (r: number, start: number, end: number, note: string, lines: [number, number][]) => {
    const c = await session(rets[r].email)
    await ok(c.rpc('create_sales_report', {
      p_retailer_id: rets[r].id, p_period_start: day(start), p_period_end: day(end), p_note: note,
      p_items: lines.map(([i, q]) => ({ product_id: pid(i), qty_sold: q }))
    }), 'create_sales_report')
  }

  // --- Cycle de consignation (ordre réel : livraison, ventes, réassort qui règle les ventes) ---
  // Le Cèdre : livraison, 2 semaines de ventes, réassort (règle ces ventes), puis ventes encore dues
  await deliver(0, day(-70), 'Première livraison de la saison', items([0,1,2,3,4,5,6,7,8,9,10,11], [24,18,30,30,20,36,24,20,20,40,30,24]), true)
  await sell(0, -63, -57, 'Bonne première semaine', [[0,4],[2,6],[5,9],[9,10],[11,5]])
  await sell(0, -56, -50, '', [[0,3],[1,4],[3,5],[5,8],[9,7]])
  await deliver(0, day(-30), 'Réassort automne', items([5,6,12,13,14,15,16,17], [24,12,20,18,18,30,20,20]), true)
  await sell(0, -28, -22, 'Pic du week-end', [[5,10],[6,6],[12,5],[13,4],[15,8]])
  await sell(0, -14, -8, '', [[5,7],[6,4],[9,6],[14,3],[17,5]])
  await sell(0, -7, -1, 'Semaine calme', [[5,4],[9,3],[16,2]])
  await deliver(0, day(-2), 'Livraison en préparation (brouillon)', items([18,19], [24,24]), false)
  // Épicerie du Marais : ouverture, ventes, un réassort qui règle les deux premières semaines, puis ventes dues
  await deliver(1, day(-60), 'Ouverture du dépôt', items([0,2,3,5,7,9,11,13,15,17,19], [12,24,24,24,20,30,24,12,24,20,20]), true)
  await sell(1, -49, -43, '', [[0,3],[3,6],[5,7],[9,8],[13,2]])
  await sell(1, -21, -15, 'Marché de Noël en approche', [[5,9],[9,9],[11,6],[17,5]])
  await deliver(1, day(-12), 'Réassort de décembre', items([5,9,11], [16,17,6]), true)
  await sell(1, -7, -1, '', [[3,4],[7,5],[19,6]])
  await deliver(1, day(-1), 'Réassort à valider', items([5,9], [12,12]), false)
  // Comptoir Bio Lumière : démarrage récent, une vente (rapport du mois courant manquant)
  await deliver(2, day(-20), 'Démarrage du dépôt', items([1,4,6,8,10,12,14,16,18], [12,12,12,12,24,12,12,12,12]), true)
  await sell(2, -14, -8, 'Première vente', [[10,6],[12,3]])
  // Une livraison saisie en double puis annulée (son règlement est annulé avec elle)
  const cancelled = await deliver(0, day(-45), 'Erreur de commande, annulée', items([18], [6]), true)
  await ok(sup.rpc('cancel_consignment', { p_consignment_id: cancelled, p_reason: 'Livraison saisie en double' }), 'cancel_consignment')

  // --- Ajustements : casse, perte, correction d'inventaire -----------------
  const adj = async (r: number, p: number, delta: number, reason: string, as: 'supplier' | 'retailer') => {
    const c = as === 'supplier' ? sup : await session(rets[r].email)
    await ok(c.rpc('create_adjustment', { p_retailer_id: rets[r].id, p_product_id: pid(p), p_qty_delta: delta, p_reason: reason }), 'create_adjustment')
  }
  await adj(0, 14, -2, 'Bougies cassées au transport', 'retailer')
  await adj(0, 9, -3, 'Savons abîmés par l’humidité', 'retailer')
  await adj(1, 7, -1, 'Pot de confiture fêlé', 'retailer')
  await adj(1, 5, 2, 'Inventaire : 2 pots retrouvés en réserve', 'supplier')
  await adj(2, 10, -1, 'Produit de démonstration offert', 'retailer')

  // --- Rappels mensuels : un envoyé le mois précédent, un simulé ----------
  const prev = new Date(); prev.setUTCMonth(prev.getUTCMonth() - 1)
  const period = prev.toISOString().slice(0, 7)
  await ok(admin.from('reminder_logs').insert([
    { retailer_id: rets[2].id, period, reminder_type: 'MONTHLY_MISSING_REPORT', status: 'DRY_RUN' }
  ]), 'reminder_logs')

  console.log('Seed démo terminé.')
  console.log(`Fournisseur : ${SUPPLIER.email} / ${DEMO_PASSWORD}`)
  for (const r of rets) console.log(`Détaillant  : ${r.email} / ${DEMO_PASSWORD}  (${r.name})`)
}
main().catch(e => { console.error('SEED DÉMO ÉCHEC:', e.message ?? e); process.exit(1) })
