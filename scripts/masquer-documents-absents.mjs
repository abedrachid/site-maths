/* ────────────────────────────────────────────────────────────
   MathsElites — Masquer les documents absents
   Après le build, retire des pages les onglets et liens « Voir »
   dont le PDF n'existe pas dans le site construit. Rien à modifier
   dans les pages : déposer le PDF suffit à faire revenir l'onglet.
   ──────────────────────────────────────────────────────────── */
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VISIONNEUSE = /<div class="doc-viewer"[\s\S]*?<\/iframe>\s*<\/div>/g;
const ONGLET = /[ \t]*<button class="doc-tab[^"]*"[^>]*>[\s\S]*?<\/button>\n?/g;
const LIEN = /<a class="doc-open"[^>]*>[\s\S]*?<\/a>/g;
const INTRO = /<p>(?:(?!<\/p>)[\s\S])*(?:Cliquez sur un (?:onglet|document))(?:(?!<\/p>)[\s\S])*<\/p>\s*/g;
const NOTE = '<p class="doc-absent"><em>Les documents de ce chapitre seront ajoutés prochainement.</em></p>';

const attribut = (balise, nom) => balise.match(new RegExp(`\\s${nom}="([^"]*)"`))?.[1] ?? '';

export function nettoyer(html, existe) {
  const present = (balise) => {
    const src = attribut(balise, 'data-src');
    return !src.startsWith('/pdf/') || existe(src);
  };
  let vide = false;

  html = html.replace(VISIONNEUSE, (bloc) => {
    const onglets = bloc.match(ONGLET) ?? [];
    const gardes = onglets.filter(present);
    if (gardes.length === onglets.length) return bloc;
    if (gardes.length === 0 && !bloc.includes('doc-soon')) {
      vide = true;
      return NOTE;
    }
    bloc = bloc.replace(ONGLET, (o) => (present(o) ? o : ''));
    // L'onglet ouvert par défaut a disparu : ouvrir le premier restant.
    if (gardes.length && !gardes.some((o) => /class="doc-tab active"/.test(o))) {
      const src = attribut(gardes[0], 'data-src');
      const titre = attribut(gardes[0], 'data-title');
      bloc = bloc
        .replace('class="doc-tab"', 'class="doc-tab active"')
        .replace(/(<span class="doc-current">)[^<]*/, (_, debut) => debut + titre)
        .replace(/(<a class="doc-download" href=")[^"]*/, (_, debut) => debut + src)
        .replace(/(<iframe class="doc-frame" src=")[^"]*/, (_, debut) => debut + src);
    }
    return bloc;
  });

  // Pages en tableau : lien « Voir » → « Bientôt ».
  const liens = html.match(LIEN) ?? [];
  if (liens.some((a) => !present(a))) {
    html = html.replace(LIEN, (a) => (present(a) ? a : '<em>Bientôt</em>'));
    if (!liens.some(present)) {
      html = html.replace(VISIONNEUSE, (bloc) => (bloc.includes('doc-tab') ? bloc : NOTE));
      vide = true;
    }
  }

  return vide ? html.replace(INTRO, '') : html;
}

export function masquerDocumentsAbsents() {
  return {
    name: 'mathselites-documents-absents',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const racine = fileURLToPath(dir);
        const existe = (url) => existsSync(join(racine, decodeURIComponent(url.split(/[?#]/)[0])));
        let pages = 0;
        for (const f of await readdir(racine, { recursive: true })) {
          if (!f.endsWith('.html')) continue;
          const chemin = join(racine, f);
          const avant = await readFile(chemin, 'utf8');
          const apres = nettoyer(avant, existe);
          if (apres !== avant) {
            await writeFile(chemin, apres);
            pages++;
          }
        }
        logger.info(`${pages} page(s) avec documents absents masqués`);
      },
    },
  };
}
