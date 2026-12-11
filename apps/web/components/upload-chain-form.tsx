'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import { istLocalToIso } from '@/lib/format';
import type { Chain, CsvRowError } from '@/lib/types';
import { Button, Card, ErrorBanner, Field, inputCls } from './ui';

function isRowErrors(d: unknown): d is CsvRowError[] {
  return Array.isArray(d) && d.every((x) => typeof x === 'object' && x !== null && 'row' in x);
}

export function UploadChainForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [spot, setSpot] = useState('26080.45');
  const [lotSize, setLotSize] = useState('65');
  const [snapshot, setSnapshot] = useState('2026-12-11T10:30');

  const upload = useMutation({
    mutationFn: (form: FormData) => api<Chain>('/chains', { body: form }),
    onSuccess: async (chain) => {
      await qc.invalidateQueries({ queryKey: ['chains'] });
      router.push(`/chains/${chain.id}`);
    },
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    form.append('spot', spot);
    form.append('lotSize', lotSize);
    form.append('snapshotTime', istLocalToIso(snapshot));
    upload.mutate(form);
  }

  const rowErrors =
    upload.error instanceof ApiError && isRowErrors(upload.error.details)
      ? upload.error.details
      : null;

  return (
    <Card title="Upload an option chain">
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-4">
        <div className="md:col-span-4">
          <Field
            label="CSV file"
            hint="Columns: symbol,expiry,strike,type,ltp,bid,ask,oi. One symbol and one expiry per file."
          >
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              required
              className={`${inputCls} file:mr-3 file:rounded-md file:border-0 file:bg-slate-100 file:px-3 file:py-1`}
            />
          </Field>
        </div>
        <Field label="Spot price">
          <input
            className={inputCls}
            inputMode="decimal"
            required
            value={spot}
            onChange={(e) => setSpot(e.target.value)}
          />
        </Field>
        <Field label="Lot size" hint="NIFTY is 65 since Jan 2026">
          <input
            className={inputCls}
            inputMode="numeric"
            required
            value={lotSize}
            onChange={(e) => setLotSize(e.target.value)}
          />
        </Field>
        <Field label="Snapshot time (IST)" hint="Read as India time, whatever your computer's zone">
          <input
            className={inputCls}
            type="datetime-local"
            required
            value={snapshot}
            onChange={(e) => setSnapshot(e.target.value)}
          />
        </Field>
        <div className="flex items-end">
          <Button type="submit" loading={upload.isPending} className="w-full">
            Upload and validate
          </Button>
        </div>
      </form>

      {upload.error && (
        <div className="mt-4 space-y-3">
          <ErrorBanner error={upload.error} title="Upload rejected" />
          {rowErrors && (
            <div className="overflow-x-auto rounded-lg border border-red-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-red-50 text-red-900">
                  <tr>
                    <th className="px-3 py-2">CSV line</th>
                    <th className="px-3 py-2">Column</th>
                    <th className="px-3 py-2">Value</th>
                    <th className="px-3 py-2">Problem</th>
                  </tr>
                </thead>
                <tbody>
                  {rowErrors.map((e, i) => (
                    <tr key={i} className="border-t border-red-100">
                      <td className="num px-3 py-1.5 font-medium">{e.row || '–'}</td>
                      <td className="px-3 py-1.5">{e.field ?? '–'}</td>
                      <td className="num px-3 py-1.5 font-mono text-xs">{e.value ?? ''}</td>
                      <td className="px-3 py-1.5">{e.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
