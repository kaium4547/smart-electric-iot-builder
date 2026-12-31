import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Copy, Download, Eye, EyeOff, KeyRound, Printer, RefreshCw, ShieldCheck } from 'lucide-react';
import { useStudio } from '../contexts/StudioContext';
import {
  HardwareVerificationStatus,
  SoftwareVerificationStatus,
  buildQrPairingPayload,
  buildSinglePagePdfFromJpeg,
  dataUrlToUint8Array,
  isSafePairingToken,
  validateIdentityUniqueness,
} from '../lib/productIdentity';
import { triggerFileDownload } from '../lib/studioStorage';

const LABEL_SIZES = [
  { id: '70x40', label: '70 × 40 mm', widthMm: 70, heightMm: 40 },
  { id: '50x30', label: '50 × 30 mm', widthMm: 50, heightMm: 30 },
  { id: '80x50', label: '80 × 50 mm', widthMm: 80, heightMm: 50 },
] as const;

export function ProductIdentityView() {
  const {
    projects,
    activeProject,
    updateProject,
    cloneProjectIdentity,
    rotatePairingToken,
    getActivePairingSecret,
    appendBuildLog,
  } = useStudio();

  const [tab, setTab] = useState<'identity' | 'label'>('identity');
  const [labelSizeId, setLabelSizeId] = useState<(typeof LABEL_SIZES)[number]['id']>('70x40');
  const [includeOtpInLabel, setIncludeOtpInLabel] = useState(false);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const id = activeProject.identity;
  const pairingSecret = getActivePairingSecret(id.device_uuid);
  const uniqueness = useMemo(() => validateIdentityUniqueness(projects.map((p) => p.identity)), [projects]);
  const selectedSize = LABEL_SIZES.find((s) => s.id === labelSizeId) ?? LABEL_SIZES[0];

  const qrContent = useMemo(() => {
    return buildQrPairingPayload({
      brand: id.brand_id,
      productId: id.product_id,
      serialNumber: id.serial_number,
      model: id.model_number,
      hwRev: id.hardware_revision,
      fwVer: id.firmware_version,
      proto: id.protocol_version,
      uuid: id.device_uuid,
      oneTimeToken: includeOtpInLabel && pairingSecret ? pairingSecret.token : undefined,
    });
  }, [id, includeOtpInLabel, pairingSecret]);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(qrContent, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 320,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrPreviewUrl(url);
      })
      .catch(() => {
        if (active) setQrPreviewUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrContent]);

  const tokenSafety = pairingSecret
    ? isSafePairingToken(pairingSecret.token, id.serial_number, id.product_id)
    : { safe: false, reason: 'No active session token in memory. Click Generate One-Time Token.' };

  const renderLabelCanvas = async (): Promise<HTMLCanvasElement> => {
    // 300 DPI equivalent (~11.81 px/mm)
    const PX_PER_MM = 12;
    const width = selectedSize.widthMm * PX_PER_MM;
    const height = selectedSize.heightMm * PX_PER_MM;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize canvas renderer.');

    // Crisp white label background & thin border
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, width - 20, height - 20);

    // Top brand header strip
    const headerH = Math.round(height * 0.22);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 10, width - 20, headerH);

    let textStartX = 28;
    if (logoDataUrl) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const box = headerH - 22;
          ctx.drawImage(img, 26, 21, box, box);
          textStartX = 26 + box + 16;
          resolve();
        };
        img.onerror = () => resolve();
        img.src = logoDataUrl;
      });
    } else {
      // Minimal geometric lightning bolt emblem
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(46, 22);
      ctx.lineTo(30, 10 + headerH * 0.56);
      ctx.lineTo(44, 10 + headerH * 0.56);
      ctx.lineTo(38, headerH - 4);
      ctx.lineTo(58, 10 + headerH * 0.44);
      ctx.lineTo(44, 10 + headerH * 0.44);
      ctx.closePath();
      ctx.fill();
      textStartX = 72;
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${Math.round(headerH * 0.42)}px sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(id.brand_name, textStartX, 10 + headerH * 0.52);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = `600 ${Math.round(headerH * 0.26)}px monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(id.hardware_revision, width - 28, 10 + headerH * 0.52);
    ctx.textAlign = 'left';

    // QR code on right side
    const qrSize = Math.round(Math.min(width * 0.34, height - headerH - 48));
    const qrX = width - qrSize - 28;
    const qrY = headerH + 28;

    const qrCanvasData = await QRCode.toDataURL(qrContent, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: qrSize,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    await new Promise<void>((resolve) => {
      const qrImg = new Image();
      qrImg.onload = () => {
        ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
        resolve();
      };
      qrImg.onerror = () => resolve();
      qrImg.src = qrCanvasData;
    });

    // Technical text column on left
    const bodyX = 28;
    let y = headerH + 46;
    const lineGap = Math.round(height * 0.095);

    ctx.fillStyle = '#0f172a';
    ctx.font = `700 ${Math.round(height * 0.088)}px sans-serif`;
    ctx.fillText(`Model: ${id.model_number}`, bodyX, y);
    y += lineGap * 0.92;

    ctx.fillStyle = '#334155';
    ctx.font = `600 ${Math.round(height * 0.056)}px monospace`;
    ctx.fillText(`PID: ${id.product_id}`, bodyX, y);
    y += lineGap * 0.78;
    ctx.fillText(`S/N: ${id.serial_number}`, bodyX, y);
    y += lineGap * 0.78;
    ctx.fillText(`FW: v${id.firmware_version}  Proto: v${id.protocol_version}`, bodyX, y);
    y += lineGap * 0.95;

    ctx.fillStyle = '#0f172a';
    ctx.font = `600 ${Math.round(height * 0.052)}px sans-serif`;
    ctx.fillText(`Input: ${id.input_voltage}`, bodyX, y);
    y += lineGap * 0.72;
    ctx.fillText(`Output: ${id.output_spec}`, bodyX, y);

    // Bottom notice
    ctx.fillStyle = '#64748b';
    ctx.font = `500 ${Math.round(height * 0.04)}px sans-serif`;
    ctx.fillText(
      includeOtpInLabel ? 'PAIRING CARD — KEEP ONE-TIME CODE PRIVATE' : 'PUBLIC PRODUCT LABEL — DO NOT OPEN LIVE ENCLOSURE',
      bodyX,
      height - 26,
    );

    return canvas;
  };

  const handleExportPng = async () => {
    const canvas = await renderLabelCanvas();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return;
    triggerFileDownload(`${id.serial_number}-${selectedSize.id}.png`, blob, 'image/png');
    appendBuildLog(`Exported PNG product label for ${id.serial_number} (${selectedSize.label}).`);
    setFeedback(`Downloaded ${id.serial_number}-${selectedSize.id}.png (300 DPI equivalent).`);
  };

  const handleExportPdf = async () => {
    const canvas = await renderLabelCanvas();
    const jpegUrl = canvas.toDataURL('image/jpeg', 0.95);
    const jpegBytes = dataUrlToUint8Array(jpegUrl);
    const pdfBytes = buildSinglePagePdfFromJpeg({
      jpegBytes,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
      pageWidthMm: selectedSize.widthMm,
      pageHeightMm: selectedSize.heightMm,
      title: `${id.brand_name} ${id.model_number} ${id.serial_number}`,
    });
    const pdfBlob = new Blob([pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer], {
      type: 'application/pdf',
    });
    triggerFileDownload(`${id.serial_number}-${selectedSize.id}.pdf`, pdfBlob, 'application/pdf');
    appendBuildLog(`Exported printable PDF label for ${id.serial_number} (${selectedSize.label}).`);
    setFeedback(`Downloaded ${id.serial_number}-${selectedSize.id}.pdf sized to exact ${selectedSize.label} dimensions.`);
  };

  const handleExportIdentityCsv = () => {
    const headers = [
      'product_id',
      'model_number',
      'serial_number',
      'device_uuid',
      'hardware_revision',
      'firmware_version',
      'protocol_version',
      'mcu_board_id',
      'channel_count',
      'batch_id',
      'manufactured_date',
      'hardware_status',
    ];
    const row = [
      id.product_id,
      id.model_number,
      id.serial_number,
      id.device_uuid,
      id.hardware_revision,
      id.firmware_version,
      id.protocol_version,
      id.mcu_board_id,
      String(id.channel_count),
      id.manufacturing_record.batch_id,
      id.manufacturing_record.manufactured_date,
      id.manufacturing_record.hardware_status,
    ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`);
    const csv = `${headers.join(',')}\n${row.join(',')}\n`;
    triggerFileDownload(`${id.serial_number}-identity.csv`, csv, 'text/csv');
    appendBuildLog(`Exported CSV identity record for ${id.serial_number} (pairing token excluded).`);
    setFeedback(`Downloaded ${id.serial_number}-identity.csv (no secrets included).`);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setLogoDataUrl(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    setFeedback(`Copied ${label} to clipboard.`);
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Product Identity & Label Designer
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Unique serial registry, separate one-time pairing tokens, and printable PNG / PDF labels
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-md bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab('identity')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              tab === 'identity'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Identity & Pairing
          </button>
          <button
            type="button"
            onClick={() => setTab('label')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors cursor-pointer ${
              tab === 'label'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Label Designer (PDF / PNG)
          </button>
        </div>
      </section>

      {feedback && (
        <div className="px-4 py-2.5 text-xs rounded-md border border-sky-200 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-900 dark:text-sky-200">
          {feedback}
        </div>
      )}

      {tab === 'identity' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            {/* Core Permanent Fields */}
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Permanent Identity Fields</h3>
                <button
                  type="button"
                  onClick={() => {
                    const minted = cloneProjectIdentity(activeProject.id);
                    if (minted) {
                      setFeedback(`Generated new unique unit ${minted.project.identity.serial_number}.`);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Mint New Unique Unit</span>
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Brand Name</label>
                  <input
                    value={id.brand_name}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: { ...p.identity, brand_name: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Model Number</label>
                  <input
                    value={id.model_number}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: { ...p.identity, model_number: e.target.value.toUpperCase() },
                        descriptor: { ...p.descriptor, model: e.target.value.toUpperCase() },
                      }))
                    }
                    className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Product ID (Public)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={id.product_id}
                      className="w-full px-3 py-2 font-mono tabular-nums rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(id.product_id, 'Product ID')}
                      className="p-2 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Serial Number (Public, Not Secret)</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={id.serial_number}
                      className="w-full px-3 py-2 font-mono tabular-nums rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(id.serial_number, 'Serial Number')}
                      className="p-2 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Device UUID</label>
                  <input
                    readOnly
                    value={id.device_uuid}
                    className="w-full px-3 py-2 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Hardware Revision</label>
                  <input
                    value={id.hardware_revision}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: { ...p.identity, hardware_revision: e.target.value },
                        descriptor: { ...p.descriptor, hardware_revision: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Firmware Version</label>
                  <input
                    value={id.firmware_version}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: { ...p.identity, firmware_version: e.target.value },
                        descriptor: { ...p.descriptor, firmware_version: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Input Voltage Spec</label>
                  <input
                    value={id.input_voltage}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: { ...p.identity, input_voltage: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Output Channel Spec</label>
                  <input
                    value={id.output_spec}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: { ...p.identity, output_spec: e.target.value },
                      }))
                    }
                    className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            {/* Manufacturing & Separate Verification Records */}
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Manufacturing Record & Verification Separation
              </h3>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Batch ID</label>
                  <input
                    value={id.manufacturing_record.batch_id}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: {
                          ...p.identity,
                          manufacturing_record: { ...p.identity.manufacturing_record, batch_id: e.target.value },
                        },
                      }))
                    }
                    className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Software Verification</label>
                  <select
                    value={id.manufacturing_record.software_status}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: {
                          ...p.identity,
                          manufacturing_record: {
                            ...p.identity.manufacturing_record,
                            software_status: e.target.value as SoftwareVerificationStatus,
                          },
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="untested">Untested</option>
                    <option value="schema_validated">Schema Validated</option>
                    <option value="simulated">Simulated</option>
                    <option value="software_tested">Software Tested</option>
                    <option value="compiled">Compiled (.bin)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-slate-400 mb-1">Hardware Verification</label>
                  <select
                    value={id.manufacturing_record.hardware_status}
                    onChange={(e) =>
                      updateProject(activeProject.id, (p) => ({
                        ...p,
                        identity: {
                          ...p.identity,
                          manufacturing_record: {
                            ...p.identity.manufacturing_record,
                            hardware_status: e.target.value as HardwareVerificationStatus,
                          },
                        },
                      }))
                    }
                    className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="not_tested">Not Tested</option>
                    <option value="bench_tested">Bench Tested</option>
                    <option value="hardware_tested">Hardware Tested</option>
                    <option value="verified">Verified</option>
                  </select>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Registry uniqueness check:{' '}
                <strong className={uniqueness.valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}>
                  {uniqueness.valid ? `All ${projects.length} identities unique` : 'Duplicate detected'}
                </strong>
              </p>
            </div>
          </div>

          {/* Separate Private One-Time Pairing Token Panel */}
          <div className="space-y-4">
            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">One-Time Pairing Token</h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Stored strictly in memory for this session — never written to public JSON exports or derived from the serial number.
              </p>

              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Current session OTP</span>
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="p-1 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                  >
                    {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="font-mono text-xs break-all text-slate-900 dark:text-slate-100">
                  {pairingSecret
                    ? showToken
                      ? pairingSecret.token
                      : `${pairingSecret.token.slice(0, 10)}••••••••••••••••••••`
                    : 'Not generated in this session'}
                </p>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{tokenSafety.safe ? 'Cryptographic 128-bit token separate from serial' : tokenSafety.reason}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  rotatePairingToken(id.device_uuid);
                  setShowToken(true);
                  setFeedback('Generated fresh one-time pairing token in session memory.');
                }}
                className="w-full px-3 py-2 text-xs font-medium rounded bg-slate-900 dark:bg-sky-700 text-white hover:bg-slate-800 dark:hover:bg-sky-800 cursor-pointer"
              >
                {pairingSecret ? 'Rotate One-Time Token' : 'Generate One-Time Token'}
              </button>
            </div>

            <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center text-center gap-3">
              {qrPreviewUrl ? (
                <img
                  src={qrPreviewUrl}
                  alt={`QR code for ${id.serial_number}`}
                  className="w-36 h-36 rounded border border-slate-200 bg-white p-1"
                />
              ) : (
                <div className="w-36 h-36 rounded border border-slate-200 bg-slate-100" />
              )}
              <div className="text-xs text-slate-600 dark:text-slate-400">
                <p className="font-mono font-medium text-slate-900 dark:text-slate-100">{id.serial_number}</p>
                <p className="mt-0.5 text-[11px]">Public descriptor QR (offline-generated)</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'label' && (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 p-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
            <div className="w-full max-w-lg bg-white text-slate-900 border-2 border-slate-900 rounded-xs shadow-sm overflow-hidden">
              <div className="bg-slate-900 text-white px-5 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {logoDataUrl ? (
                    <img src={logoDataUrl} alt="Company logo" className="w-6 h-6 object-contain bg-white rounded-xs p-0.5" />
                  ) : (
                    <svg viewBox="0 0 24 24" className="w-5 h-5 text-sky-400 shrink-0" fill="currentColor" aria-hidden="true">
                      <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
                    </svg>
                  )}
                  <span className="font-semibold tracking-wide text-sm truncate">{id.brand_name}</span>
                </div>
                <span className="font-mono text-xs text-slate-300 shrink-0">{id.hardware_revision}</span>
              </div>

              <div className="p-5 flex items-center justify-between gap-5">
                <div className="space-y-1.5 text-xs min-w-0">
                  <p className="text-base font-semibold text-slate-900">Model: {id.model_number}</p>
                  <p className="font-mono tabular-nums text-slate-700">PID: {id.product_id}</p>
                  <p className="font-mono tabular-nums text-slate-700">S/N: {id.serial_number}</p>
                  <p className="font-mono text-slate-600">
                    FW: v{id.firmware_version} · Proto: v{id.protocol_version}
                  </p>
                  <div className="pt-2 space-y-0.5 text-slate-900 font-medium">
                    <p>Input: {id.input_voltage}</p>
                    <p>Output: {id.output_spec}</p>
                  </div>
                </div>
                <div className="shrink-0 text-center">
                  {qrPreviewUrl ? (
                    <img src={qrPreviewUrl} alt="Product QR Code" className="w-28 h-28 border border-slate-200" />
                  ) : (
                    <div className="w-28 h-28 bg-slate-100 border border-slate-200" />
                  )}
                  <p className="mt-1 text-[10px] font-mono text-slate-500">
                    {includeOtpInLabel ? 'Pairing Card' : 'Public Label'}
                  </p>
                </div>
              </div>

              <div className="px-5 py-2 border-t border-slate-200 text-[10px] font-medium text-slate-500">
                {includeOtpInLabel
                  ? 'PAIRING CARD — CONTAINS ONE-TIME SETUP CODE. DO NOT SHARE PUBLICLY.'
                  : 'SMART ELECTRIC STUDIO · VERIFY ISOLATION BEFORE SERVICING MAINS TERMINALS'}
              </div>
            </div>
          </div>

          <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4 text-xs">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Label Export Settings</h3>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1.5">Physical Label Size</label>
              <select
                value={labelSizeId}
                onChange={(e) => setLabelSizeId(e.target.value as (typeof LABEL_SIZES)[number]['id'])}
                className="w-full px-3 py-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {LABEL_SIZES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 dark:text-slate-400 mb-1.5">Company Logo (Optional)</label>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="px-3 py-2 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Upload Local Logo
                </button>
                {logoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoDataUrl(null)}
                    className="px-3 py-2 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <label className="flex items-start gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={includeOtpInLabel}
                onChange={(e) => setIncludeOtpInLabel(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span className="text-slate-600 dark:text-slate-400 leading-relaxed">
                Include temporary one-time pairing token inside QR code (use only for sealed box pairing cards, never on exterior casing).
              </span>
            </label>

            <div className="pt-2 space-y-2">
              <button
                type="button"
                onClick={() => void handleExportPdf()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded bg-sky-700 text-white hover:bg-sky-800 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Download Printable PDF ({selectedSize.label})</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportPng()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download High-DPI PNG</span>
              </button>
              <button
                type="button"
                onClick={handleExportIdentityCsv}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Identity CSV (No Secrets)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
