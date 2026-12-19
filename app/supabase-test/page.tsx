'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/src/lib/supabase';

const CANDIDATE_TABLES = ['products', 'medicines', 'inventory'];

export default function SupabaseTestPage() {
  const [rows, setRows] = useState<unknown[]>([]);
  const [activeTable, setActiveTable] = useState<string>('checking...');
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    async function runCheck() {
      const errors: string[] = [];

      for (const table of CANDIDATE_TABLES) {
        const { data, error } = await supabase.from(table).select('*').limit(10);
        if (!error) {
          setActiveTable(table);
          setRows(data ?? []);
          setErrMsg(null);
          return;
        }
        errors.push(`${table}: ${error.message}`);
      }

      setActiveTable('none found');
      setErrMsg(errors.join(' | '));
    }

    runCheck();
  }, []);

  return (
    <main className="p-8 space-y-4">
      <h1 className="text-2xl font-bold">Supabase Connection Test</h1>
      <p className="text-sm text-gray-600">Table used: <strong>{activeTable}</strong></p>
      {errMsg ? (
        <p className="text-red-600">Error: {errMsg}</p>
      ) : (
        <pre className="p-4 bg-gray-100 rounded text-sm overflow-auto">
          {JSON.stringify(rows, null, 2)}
        </pre>
      )}
    </main>
  );
}
