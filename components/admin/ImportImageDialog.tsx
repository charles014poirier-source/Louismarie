'use client';

// Import d'une nouvelle photographie dans la médiathèque, depuis l'administration.
//
// Étapes : choisir un fichier → compression et variantes dans le navigateur, avec aperçu →
// textes et point de recadrage → envoi des fichiers, puis écriture de la ligne. Rien n'est
// écrit tant que la personne n'a pas vu le résultat et confirmé ; si l'écriture échoue, les
// fichiers déjà envoyés sont retirés.

import { useEffect, useRef, useState, type DragEvent } from 'react';
import { getAdminClient } from '@/lib/admin/client';
import { useAdminData } from '@/lib/admin/data';
import {
  ALT_MAX,
  CAPTION_MAX,
  IMPORT_MAX_BYTES,
  IMPORT_TYPES,
  describeStorageError,
  importedRow,
  importProblem,
  prepareImage,
  type PreparedImage,
} from '@/lib/admin/import-image';
import { describeError } from '@/lib/admin/mutations';
import { useAdminSession } from '@/lib/admin/session';
import { permissions } from '@/lib/admin/roles';
import { MEDIA_BUCKET, imageStorageFolder } from '@/lib/content/storage';
import { DialogFrame } from '@/components/admin/Dialogs';
import { TextField } from '@/components/admin/form';
import { useToasts } from '@/components/admin/Toasts';
import { Button } from '@/components/admin/ui';

type Stage = 'choose' | 'preparing' | 'review' | 'sending';
type Prepared = PreparedImage;

const FOCUS = /^\d{1,3}% \d{1,3}%$/;
const DASHES = 'block w-full cursor-pointer rounded-lg border-2 border-dashed border-zinc-300 px-4 py-10 text-center text-sm text-zinc-600 transition-colors hover:border-zinc-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900';

function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}

const clamp = (value: number) => Math.min(100, Math.max(0, value));

export function ImportImageDialog({ onClose }: { onClose: () => void }) {
  const { refresh } = useAdminData();
  const { session } = useAdminSession();
  const { notify } = useToasts();
  const [stage, setStage] = useState<Stage>('choose');
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [originalBytes, setOriginalBytes] = useState<number | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0, label: '' });
  const [problem, setProblem] = useState<string | null>(null);
  const [fieldProblems, setFieldProblems] = useState<{ alt?: string; caption?: string; focus?: string }>({});
  const [texts, setTexts] = useState({ alt: '', caption: '', focus: '50% 50%' });
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<Prepared | null>(null);
  const busy = stage === 'preparing' || stage === 'sending';
  const allowed = permissions(session?.role ?? null).edit;
  const [focusX, focusY] = (texts.focus.match(/\d+/g) ?? ['50', '50']).map(Number);

  // Les adresses d'aperçu sont des ressources du navigateur : révoquées dès qu'elles ne servent plus.
  const discard = (image: Prepared | null) => {
    if (image) URL.revokeObjectURL(image.previewUrl);
  };
  useEffect(() => () => discard(preview.current), []);

  function set(key: 'alt' | 'caption' | 'focus', value: string) {
    setTexts((current) => ({ ...current, [key]: value }));
    setFieldProblems((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  async function take(chosen: File | null) {
    if (!chosen) return;
    const refused = importProblem(chosen);
    if (refused) {
      setProblem(refused);
      return;
    }
    setProblem(null);
    setFieldProblems({});
    discard(preview.current);
    preview.current = null;
    setPrepared(null);
    setOriginalBytes(chosen.size);
    setStage('preparing');
    setProgress({ done: 0, total: 0, label: 'Lecture de l’image' });
    try {
      const result = await prepareImage(chosen, (done, total) => setProgress({ done, total, label: 'Compression des variantes' }));
      preview.current = result;
      setPrepared(result);
      setStage('review');
    } catch (error: unknown) {
      setProblem((error as Error).message);
      setStage('choose');
    }
  }

  function pickFocus(event: React.MouseEvent<HTMLButtonElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    set('focus', `${clamp(Math.round(((event.clientX - box.left) / box.width) * 100))}% ${clamp(Math.round(((event.clientY - box.top) / box.height) * 100))}%`);
  }

  function check(): boolean {
    const found: typeof fieldProblems = {};
    if (texts.alt.trim().length > ALT_MAX) found.alt = `${ALT_MAX} caractères au maximum.`;
    if (texts.caption.trim().length > CAPTION_MAX) found.caption = `${CAPTION_MAX} caractères au maximum.`;
    if (!FOCUS.test(texts.focus.trim())) found.focus = 'Format attendu : deux pourcentages séparés par un espace, par exemple 50% 0%.';
    setFieldProblems(found);
    if (Object.keys(found).length) {
      setProblem('Le formulaire contient des champs à corriger : ils sont signalés ci-dessous.');
      return false;
    }
    return true;
  }

  async function send() {
    const image = prepared;
    if (!image || !check()) return;
    setStage('sending');
    setProblem(null);
    // L'identifiant est choisi avant l'envoi : la base impose le dossier `images/<identifiant>`.
    const id = crypto.randomUUID();
    const folder = imageStorageFolder(id);
    const client = getAdminClient();
    const bucket = client.storage.from(MEDIA_BUCKET);
    const sent: string[] = [];
    try {
      for (const [index, entry] of image.files.entries()) {
        setProgress({ done: index, total: image.files.length, label: 'Envoi des fichiers' });
        const objectPath = `${folder}/${entry.name}`;
        // Jamais d'écrasement : un nom déjà pris est un refus, pas un remplacement.
        const uploaded = await bucket.upload(objectPath, entry.blob, { contentType: image.mime });
        if (uploaded.error) throw uploaded.error;
        sent.push(objectPath);
      }
      const inserted = await client
        .from('images')
        .insert(importedRow(id, folder, image, { alt: texts.alt.trim() || null, caption: texts.caption.trim() || null, focus: texts.focus.trim() }))
        .select('id')
        .single();
      if (inserted.error) throw inserted.error;
      setProgress({ done: image.files.length, total: image.files.length, label: 'Terminé' });
      await refresh(['images']);
      notify('success', `Image ajoutée à la médiathèque : « ${image.previewName} » (${image.files.length} variantes, ${sizeLabel(image.bytes)}).`);
      discard(image);
      preview.current = null;
      onClose();
    } catch (error: unknown) {
      // Rien ne doit rester à moitié fait : les fichiers déjà envoyés sont retirés.
      if (sent.length) await bucket.remove(sent);
      const failure = error as { code?: string; message: string };
      setProblem(failure.code && /^[0-9A-Z]{5}$/.test(failure.code) ? describeError(failure) : describeStorageError(failure));
      setStage('review');
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (busy) return;
    void take(event.dataTransfer.files?.[0] ?? null);
  }

  const accept = Object.keys(IMPORT_TYPES).join(',');

  return (
    <DialogFrame title="Ajouter une image à la médiathèque" onClose={() => (busy ? undefined : onClose())}>
      <div className="flex flex-col gap-5" onDrop={onDrop} onDragOver={(event) => event.preventDefault()}>
        {!allowed ? (
          <p role="alert" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Seul le compte administrateur peut ajouter des images.
          </p>
        ) : null}

        {stage === 'choose' || !prepared ? (
          <div>
            {/* Le champ reste monté en permanence : « Changer d’image » le réutilise. */}
            <input
              ref={input}
              id="import-fichier"
              type="file"
              accept={accept}
              className="sr-only"
              onChange={(event) => void take(event.target.files?.[0] ?? null)}
              disabled={!allowed || busy}
            />
            <label htmlFor="import-fichier" className={DASHES}>
              <span className="block font-medium text-zinc-800">Choisir une photographie</span>
              <span className="mt-1 block text-xs leading-5 text-zinc-500">
                JPEG, PNG, WebP ou AVIF — {IMPORT_MAX_BYTES / 1024 / 1024} Mo au maximum, ou déposer le fichier ici. Elle est compressée ici même, rien n’est envoyé avant votre confirmation.
              </span>
            </label>
          </div>
        ) : null}

        {stage === 'preparing' ? (
          <p role="status" className="text-sm text-zinc-700">
            {progress.label}… {progress.total ? `${progress.done} / ${progress.total}` : ''}
          </p>
        ) : null}

        {prepared && stage !== 'choose' ? (
          <>
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div>
                <button
                  type="button"
                  onClick={pickFocus}
                  className="relative block w-full overflow-hidden rounded-lg border border-zinc-200 bg-zinc-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
                  aria-label="Point de recadrage : cliquer sur l’endroit où le regard doit se poser"
                >
                  <img src={prepared.previewUrl} alt="" className="block h-auto max-h-80 w-full object-contain" />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-zinc-900 shadow"
                    style={{ left: `${focusX}%`, top: `${focusY}%` }}
                  />
                </button>
                <p className="mt-2 text-xs leading-5 text-zinc-500">Cliquer sur l’image pour placer le point de recadrage : c’est là que le regard se pose quand l’image est coupée.</p>
              </div>

              <dl className="flex flex-col gap-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-zinc-500">Fichier</dt>
                  <dd className="text-right text-zinc-900 [overflow-wrap:anywhere]">{prepared.previewName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-zinc-500">Dimensions</dt>
                  <dd className="text-zinc-900">{prepared.width} × {prepared.height} px</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-zinc-500">Poids</dt>
                  <dd className="text-right text-zinc-900">
                    Original : {originalBytes ? sizeLabel(originalBytes) : 'inconnu'}
                    <br />
                    {prepared.files.length} variantes : {sizeLabel(prepared.bytes)} en {prepared.format === 'webp' ? 'WebP' : 'JPEG'}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Variantes</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {prepared.files.map((entry) => (
                      <span key={entry.width} className="rounded-md bg-zinc-100 px-2 py-0.5 text-xs tabular-nums text-zinc-700">
                        {entry.width} px · {sizeLabel(entry.bytes)}
                      </span>
                    ))}
                  </dd>
                </div>
              </dl>
            </div>

            <TextField id="import-alt" label="Texte alternatif" value={texts.alt} onChange={(value) => set('alt', value)} max={ALT_MAX} help="Décrit l’image pour les visiteurs qui ne la voient pas." error={fieldProblems.alt} />
            <TextField id="import-caption" label="Légende" value={texts.caption} onChange={(value) => set('caption', value)} max={CAPTION_MAX} help="Affichée sous l’image, dans la galerie." error={fieldProblems.caption} />
            <TextField id="import-focus" label="Point de recadrage" value={texts.focus} onChange={(value) => set('focus', value)} placeholder="50% 50%" error={fieldProblems.focus} />
          </>
        ) : null}

        {problem ? (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900">
            {problem}
          </p>
        ) : null}

        {stage === 'sending' && prepared ? (
          <div>
            <progress max={progress.total} value={progress.done} className="h-2 w-full accent-zinc-900" aria-label="Envoi des fichiers" />
            <p role="status" className="mt-1 text-sm text-zinc-700">
              {progress.label} : {progress.done} / {progress.total} fichiers. Ne pas fermer cette fenêtre.
            </p>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {prepared && stage === 'review' ? 'Annuler' : 'Fermer'}
          </Button>
          {stage === 'review' && prepared ? (
            <>
              <Button variant="secondary" onClick={() => input.current?.click()} disabled={busy}>
                Changer d’image
              </Button>
              <Button onClick={() => void send()} disabled={busy || !allowed}>
                Ajouter à la médiathèque
              </Button>
            </>
          ) : null}
        </div>
      </div>
    </DialogFrame>
  );
}
