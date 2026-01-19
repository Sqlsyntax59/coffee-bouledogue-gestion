#!/usr/bin/env node

/**
 * Reset Production Data CLI
 *
 * Utilitaire interactif pour exécuter le reset de la base Supabase
 * en production de manière sécurisée.
 *
 * Usage:
 *   node scripts/reset-prod-cli.js
 *
 * Phases:
 *   1. Inventaire (dry-run)
 *   2. Suppression (transaction)
 *   3. Vérification (post-clean)
 */

const { createClient } = require('@supabase/supabase-js');
const readline = require('readline');
const fs = require('fs');
const path = require('path');

// Configuration
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  console.error('❌ Variables d\'environnement manquantes:');
  console.error('   - NEXT_PUBLIC_SUPABASE_URL');
  console.error('   - SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

// Utilitaires
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function ask(question) {
  return new Promise((resolve) => {
    rl.question(question, resolve);
  });
}

function log(message, type = 'info') {
  const icons = {
    info: 'ℹ️',
    success: '✅',
    warning: '⚠️',
    error: '❌',
    question: '❓'
  };
  console.log(`${icons[type]} ${message}`);
}

// Phase 1: Inventaire
async function runInventory() {
  log('PHASE 1: INVENTAIRE (Dry-Run)', 'info');
  console.log('─'.repeat(60));

  try {
    // Comptage retailers
    const { data: retailers, error: retailersError } = await supabase
      .from('retailers')
      .select('id, name, created_at, profiles!inner(role)')
      .eq('profiles.role', 'retailer');

    if (retailersError) throw retailersError;

    log(`Retailers à supprimer: ${retailers?.length || 0}`, 'warning');
    if (retailers && retailers.length > 0) {
      console.table(retailers.map(r => ({
        id: r.id,
        name: r.name,
        created_at: new Date(r.created_at).toLocaleString()
      })));
    }

    // Comptage consignments
    const { count: consignmentsCount } = await supabase
      .from('consignments')
      .select('*', { count: 'exact', head: true });

    log(`Consignments à supprimer: ${consignmentsCount || 0}`, 'warning');

    // Comptage stock_movements
    const { count: movementsCount } = await supabase
      .from('stock_movements')
      .select('*', { count: 'exact', head: true });

    log(`Stock movements à supprimer: ${movementsCount || 0}`, 'warning');

    // Comptage sales_reports
    const { count: reportsCount } = await supabase
      .from('sales_reports')
      .select('*', { count: 'exact', head: true });

    log(`Sales reports à supprimer: ${reportsCount || 0}`, 'warning');

    // Identifier supplier
    const { data: supplier } = await supabase
      .from('profiles')
      .select('user_id, role, retailers(name)')
      .eq('role', 'admin')
      .single();

    if (supplier) {
      log(`Supplier conservé: ${supplier.retailers?.name || 'N/A'}`, 'success');
    } else {
      log('⚠️ ATTENTION: Aucun supplier trouvé !', 'error');
    }

    console.log('─'.repeat(60));
    log('Inventaire terminé', 'success');

    return {
      retailersCount: retailers?.length || 0,
      consignmentsCount: consignmentsCount || 0,
      movementsCount: movementsCount || 0,
      reportsCount: reportsCount || 0,
      hasSupplier: !!supplier
    };

  } catch (error) {
    log(`Erreur inventaire: ${error.message}`, 'error');
    throw error;
  }
}

// Phase 2: Suppression
async function runDeletion() {
  log('PHASE 2: SUPPRESSION (Transaction)', 'warning');
  console.log('─'.repeat(60));

  const confirm1 = await ask('⚠️  Êtes-vous ABSOLUMENT sûr de vouloir supprimer TOUTES les données retailers ? (oui/non) ');
  if (confirm1.toLowerCase() !== 'oui') {
    log('Opération annulée', 'info');
    return false;
  }

  const confirm2 = await ask('⚠️  Dernière confirmation - Cette action est IRRÉVERSIBLE. Tapez "SUPPRIMER" pour continuer: ');
  if (confirm2 !== 'SUPPRIMER') {
    log('Opération annulée', 'info');
    return false;
  }

  try {
    log('Début de la suppression...', 'info');

    // Note: Supabase client n'a pas de support transaction natif
    // On exécute les suppressions en séquence
    // Pour une vraie transaction, utiliser le SQL directement

    // 1. Sales report items (cascade)
    log('Suppression sales_report_items...', 'info');
    const { error: error1 } = await supabase
      .from('sales_report_items')
      .delete()
      .in('report_id',
        supabase.from('sales_reports').select('id').neq('retailer_id', null)
      );
    if (error1) throw error1;

    // 2. Sales reports
    log('Suppression sales_reports...', 'info');
    const { error: error2 } = await supabase
      .from('sales_reports')
      .delete()
      .neq('retailer_id', null);
    if (error2) throw error2;

    // 3. Consignment items (cascade)
    log('Suppression consignment_items...', 'info');
    const { error: error3 } = await supabase
      .from('consignment_items')
      .delete()
      .in('consignment_id',
        supabase.from('consignments').select('id').neq('retailer_id', null)
      );
    if (error3) throw error3;

    // 4. Consignments
    log('Suppression consignments...', 'info');
    const { error: error4 } = await supabase
      .from('consignments')
      .delete()
      .neq('retailer_id', null);
    if (error4) throw error4;

    // 5. Stock movements
    log('Suppression stock_movements (ledger)...', 'info');
    const { error: error5 } = await supabase
      .from('stock_movements')
      .delete()
      .neq('retailer_id', null);
    if (error5) throw error5;

    // 6. Stock declarations (LEGACY)
    log('Suppression stock_declarations (LEGACY)...', 'info');
    const { error: error6 } = await supabase
      .from('stock_declarations')
      .delete()
      .neq('retailer_id', null);
    if (error6) throw error6;

    // 7. Profiles retailers (déclenche cascade auth.users)
    log('Suppression profiles retailers...', 'info');
    const { error: error7 } = await supabase
      .from('profiles')
      .delete()
      .eq('role', 'retailer');
    if (error7) throw error7;

    // 8. Retailers
    log('Suppression retailers...', 'info');
    const { error: error8 } = await supabase
      .from('retailers')
      .delete()
      .neq('id', null); // Attention: supprimer TOUS sauf si logique supplier
    if (error8) throw error8;

    console.log('─'.repeat(60));
    log('Suppression terminée avec succès', 'success');
    return true;

  } catch (error) {
    log(`Erreur suppression: ${error.message}`, 'error');
    log('⚠️ La base peut être dans un état incohérent', 'error');
    log('Vérifier manuellement et restaurer le backup si nécessaire', 'warning');
    throw error;
  }
}

// Phase 3: Vérification
async function runVerification() {
  log('PHASE 3: VÉRIFICATION (Post-Clean)', 'info');
  console.log('─'.repeat(60));

  try {
    const checks = [];

    // Vérifier retailers
    const { count: retailersCount } = await supabase
      .from('retailers')
      .select('*', { count: 'exact', head: true })
      .in('id', supabase.from('profiles').select('retailer_id').eq('role', 'retailer'));

    checks.push({
      test: 'Retailers supprimés',
      result: retailersCount === 0 ? '✅ OK' : `❌ Reste ${retailersCount}`,
      passed: retailersCount === 0
    });

    // Vérifier profiles
    const { count: profilesCount } = await supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('role', 'retailer');

    checks.push({
      test: 'Profiles retailers supprimés',
      result: profilesCount === 0 ? '✅ OK' : `❌ Reste ${profilesCount}`,
      passed: profilesCount === 0
    });

    // Vérifier consignments
    const { count: consignmentsCount } = await supabase
      .from('consignments')
      .select('*', { count: 'exact', head: true });

    checks.push({
      test: 'Consignments supprimés',
      result: consignmentsCount === 0 ? '✅ OK' : `❌ Reste ${consignmentsCount}`,
      passed: consignmentsCount === 0
    });

    // Vérifier stock_movements
    const { count: movementsCount } = await supabase
      .from('stock_movements')
      .select('*', { count: 'exact', head: true });

    checks.push({
      test: 'Stock movements supprimés',
      result: movementsCount === 0 ? '✅ OK' : `❌ Reste ${movementsCount}`,
      passed: movementsCount === 0
    });

    // Vérifier sales_reports
    const { count: reportsCount } = await supabase
      .from('sales_reports')
      .select('*', { count: 'exact', head: true });

    checks.push({
      test: 'Sales reports supprimés',
      result: reportsCount === 0 ? '✅ OK' : `❌ Reste ${reportsCount}`,
      passed: reportsCount === 0
    });

    // Vérifier supplier conservé
    const { data: supplier } = await supabase
      .from('profiles')
      .select('*')
      .eq('role', 'admin')
      .single();

    checks.push({
      test: 'Supplier conservé',
      result: supplier ? '✅ OK' : '❌ MANQUANT',
      passed: !!supplier
    });

    console.table(checks);

    const allPassed = checks.every(c => c.passed);
    console.log('─'.repeat(60));

    if (allPassed) {
      log('Vérification réussie - Base propre', 'success');
    } else {
      log('⚠️ Certaines vérifications ont échoué', 'warning');
    }

    return allPassed;

  } catch (error) {
    log(`Erreur vérification: ${error.message}`, 'error');
    throw error;
  }
}

// Menu principal
async function main() {
  console.clear();
  console.log('═'.repeat(60));
  console.log('🔄 RESET PRODUCTION DATA — Supabase');
  console.log('═'.repeat(60));
  console.log();

  log('⚠️  ATTENTION: Cet outil supprime TOUTES les données retailers', 'warning');
  log('Assurez-vous d\'avoir un backup Supabase récent !', 'warning');
  console.log();

  try {
    // Phase 1: Inventaire obligatoire
    const inventory = await runInventory();
    console.log();

    if (inventory.retailersCount === 0) {
      log('Aucun retailer à supprimer - Base déjà propre', 'success');
      rl.close();
      return;
    }

    const proceed = await ask('Voulez-vous continuer avec la suppression ? (oui/non) ');
    if (proceed.toLowerCase() !== 'oui') {
      log('Opération annulée', 'info');
      rl.close();
      return;
    }
    console.log();

    // Phase 2: Suppression
    const deleted = await runDeletion();
    if (!deleted) {
      rl.close();
      return;
    }
    console.log();

    // Phase 3: Vérification
    await runVerification();
    console.log();

    log('Reset terminé avec succès', 'success');
    log('Vous pouvez maintenant créer de nouveaux retailers via l\'application', 'info');

  } catch (error) {
    console.error();
    log(`Erreur fatale: ${error.message}`, 'error');
    console.error(error);
  } finally {
    rl.close();
  }
}

// Lancement
if (require.main === module) {
  main();
}

module.exports = { runInventory, runDeletion, runVerification };
