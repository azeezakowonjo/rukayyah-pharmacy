import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

function makeRxCode() {
  return 'RX-' + crypto.randomInt(2050, 9950);
}

export async function GET(req: NextRequest) {
  const rxCode = (req.nextUrl.searchParams.get('rxCode') || '').trim().toUpperCase();
  if (!rxCode) {
    const supabaseList = getServiceClient();
    if (!supabaseList) {
      return NextResponse.json({ error: 'Missing Supabase server env.' }, { status: 500 });
    }
    const { data: allRows, error: listError } = await supabaseList
      .from('prescriptions')
      .select('*')
      .order('created_at', { ascending: false, nullsFirst: false });
    if (listError) {
      return NextResponse.json({ error: listError.message, code: listError.code }, { status: 500 });
    }
    return NextResponse.json({ rows: allRows || [] });
  }

  const supabase = getServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env.' }, { status: 500 });
  }

  const { data, error } = await supabase
    .from('prescriptions')
    .select('rx_code, patient_name, prescriber_name, status, dispensed_order_ref, expires_at')
    .eq('rx_code', rxCode)
    .limit(1);

  if (error) {
    return NextResponse.json({ error: error.message, code: error.code }, { status: 500 });
  }

  return NextResponse.json({ rows: data || [] });
}

export async function POST(req: NextRequest) {
  const supabase = getServiceClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Missing Supabase server env.' }, { status: 500 });
  }

  let rxCode = '';
  let patientName = '';
  let patientPhone = '';
  let prescriberName = '';
  let prescriberRegNo = '';
  let hospitalAddress = '';
  let notes = '';
  let ndpaConsent = false;
  let file: File | null = null;

  const contentType = req.headers.get('content-type') || '';
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData();
    rxCode = String(form.get('rx_code') || '').trim().toUpperCase();
    patientName = String(form.get('patient_name') || '').trim();
    patientPhone = String(form.get('patient_phone') || '').trim();
    prescriberName = String(form.get('prescriber_name') || '').trim();
    prescriberRegNo = String(form.get('prescriber_reg_no') || '').trim().toUpperCase();
    hospitalAddress = String(form.get('hospital_address') || '').trim();
    notes = String(form.get('notes') || '').trim();
    const consentRaw = String(form.get('ndpa_consent') || form.get('consent') || '').toLowerCase();
    ndpaConsent = consentRaw === 'true' || consentRaw === '1' || consentRaw === 'on';
    const maybeFile = form.get('file');
    if (maybeFile && typeof maybeFile === 'object' && 'arrayBuffer' in maybeFile && (maybeFile as File).size > 0) {
      file = maybeFile as File;
    }
  } else {
    const body = await req.json().catch(() => ({}));
    rxCode = String(body.rx_code || '').trim().toUpperCase();
    patientName = String(body.patient_name || '').trim();
    patientPhone = String(body.patient_phone || '').trim();
    prescriberName = String(body.prescriber_name || '').trim();
    prescriberRegNo = String(body.prescriber_reg_no || '').trim().toUpperCase();
    hospitalAddress = String(body.hospital_address || '').trim();
    notes = String(body.notes || '').trim();
    ndpaConsent = Boolean(body.ndpa_consent ?? body.consent);
  }

  if (!patientName || !patientPhone || !prescriberName || !prescriberRegNo || !hospitalAddress) {
    return NextResponse.json({ error: 'All required prescription fields must be completed.' }, { status: 400 });
  }
  if (!ndpaConsent) {
    return NextResponse.json({ error: 'Explicit NDPA health-data consent is required.' }, { status: 400 });
  }

  if (!rxCode) rxCode = makeRxCode();
  let fileUrl: string | null = null;

  if (file) {
    const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
    const storagePath = `${rxCode}-${Date.now()}.${ext}`;
    const bytes = Buffer.from(await file.arrayBuffer());
    const { error: uploadError } = await supabase.storage
      .from('prescriptions')
      .upload(storagePath, bytes, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const { data: pub } = supabase.storage.from('prescriptions').getPublicUrl(storagePath);
    fileUrl = pub?.publicUrl || null;
  }

  const { error: insertError } = await supabase.from('prescriptions').insert({
    rx_code: rxCode,
    patient_name: patientName,
    patient_phone: patientPhone,
    prescriber_name: prescriberName,
    prescriber_reg_no: prescriberRegNo,
    hospital_address: hospitalAddress,
    file_url: fileUrl,
    notes: notes || null,
    ndpa_consent: true,
    status: 'PENDING_REVIEW',
  });

  if (insertError) {
    return NextResponse.json({ error: insertError.message, code: insertError.code }, { status: 500 });
  }

  return NextResponse.json({ rx_code: rxCode, file_url: fileUrl }, { status: 201 });
}