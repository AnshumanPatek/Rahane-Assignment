'use client';

import { useMutation } from '@tanstack/react-query';
import { Fragment, type ReactNode } from 'react';
import { api } from '@/lib/api';
import type { Explanation } from '@/lib/types';
import { Button, Card, ErrorBanner, Notice } from './ui';

/** Renders the small Markdown subset the prompt asks for (**bold**, _italic_, paragraphs) as React nodes: no HTML injection. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**'))
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('_') && part.endsWith('_') && part.length > 2)
      return <em key={i}>{part.slice(1, -1)}</em>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

export function ExplainPanel({
  resultId,
  initial,
}: {
  resultId: string;
  initial: Explanation | null;
}) {
  const explain = useMutation({
    mutationFn: () => api<Explanation>(`/analysis/${resultId}/explain`, { method: 'POST' }),
  });
  const data = explain.data ?? initial;

  return (
    <Card
      title="Explain this strategy"
      actions={
        !data && (
          <Button loading={explain.isPending} onClick={() => explain.mutate()}>
            Explain this strategy
          </Button>
        )
      }
    >
      {!data && !explain.isPending && !explain.error && (
        <p className="text-sm text-slate-600">
          Get a plain-English explanation for a beginner. It uses only the numbers on this page and
          gives no investment advice.
        </p>
      )}
      {explain.isPending && <p className="text-sm text-slate-600">Writing the explanation…</p>}
      <ErrorBanner error={explain.error} title="Could not explain" />
      {data && (
        <div className="space-y-3">
          {data.warnings.map((w) => (
            <Notice key={w}>{w}</Notice>
          ))}
          <div className="space-y-3 text-sm leading-relaxed text-slate-800">
            {data.text.split(/\n{2,}/).map((p, i) => (
              <p key={i}>{renderInline(p)}</p>
            ))}
          </div>
          <p className="text-xs text-slate-500">
            Source: {data.provider === 'mock' ? 'offline template (mock provider)' : data.provider}
            {data.cached ? ' · cached' : ''}
          </p>
        </div>
      )}
    </Card>
  );
}
