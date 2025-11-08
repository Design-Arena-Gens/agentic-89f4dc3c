'use client';

import { useCallback, useMemo, useState } from 'react';
import { useNetworkStore, type ActiveTool } from '../lib/store';
import type {
  CalculationResponse,
  FloorPlan,
  NetworkNode,
  PipeSegment,
  Radiator
} from '../lib/types';
import { downloadBase64File } from '../lib/utils';
import FloorPlanCanvas from '../components/FloorPlanCanvas';

const toolLabels: Record<ActiveTool, string> = {
  select: 'تحديد',
  junction: 'نقطة',
  radiator: 'ردياتور',
  collector: 'جامع',
  boiler: 'غلاية'
};

function LookupTable({
  nodes,
  pipes,
  radiators
}: {
  nodes: NetworkNode[];
  pipes: PipeSegment[];
  radiators: Radiator[];
}) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="mb-3 text-lg font-semibold">العُقد</h3>
        <div className="flex flex-col gap-3 max-h-72 overflow-y-auto text-sm">
          {nodes.map((node) => (
            <div key={node.id} className="rounded-md border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span className="font-medium">{node.name}</span>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">
                  {node.type}
                </span>
              </div>
              <div className="mt-1 grid grid-cols-2 gap-2 text-slate-600">
                <span>المعرف: {node.id}</span>
                <span>
                  الموضع: {node.x.toFixed(2)}, {node.y.toFixed(2)}
                </span>
              </div>
            </div>
          ))}
          {nodes.length === 0 && <p className="text-slate-500">لم يتم إدخال عُقد بعد.</p>}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="mb-3 text-lg font-semibold">الردياتورات</h3>
        <div className="flex flex-col gap-3 max-h-72 overflow-y-auto text-sm">
          {radiators.map((rad) => (
            <div key={rad.id} className="rounded-md border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span className="font-medium">{rad.label}</span>
                <span className="text-xs text-slate-600">{rad.powerWatts} W</span>
              </div>
              <div className="mt-1 text-slate-600">العقدة: {rad.nodeId}</div>
              {rad.designRoom && <div className="text-slate-500">الغرفة: {rad.designRoom}</div>}
            </div>
          ))}
          {radiators.length === 0 && <p className="text-slate-500">لا يوجد ردياتورات بعد.</p>}
        </div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:col-span-2">
        <h3 className="mb-3 text-lg font-semibold">خطوط الأنابيب</h3>
        <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-2 lg:grid-cols-3">
          {pipes.map((pipe) => (
            <div key={pipe.id} className="rounded-md border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <span className="font-medium">{pipe.id}</span>
                <span className="text-xs text-slate-600">{pipe.level === 'main' ? 'رئيسي' : 'فرعي'}</span>
              </div>
              <div className="mt-1 space-y-1 text-slate-600">
                <div>من: {pipe.start}</div>
                <div>إلى: {pipe.end}</div>
                <div>الطول: {pipe.length.toFixed(2)} م</div>
              </div>
            </div>
          ))}
          {pipes.length === 0 && <p className="text-slate-500">لا توجد خطوط بعد.</p>}
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  const {
    floors,
    floorPlan,
    nodes,
    pipes,
    radiators,
    collectors,
    boilerNodeId,
    settings,
    ui,
    setFloors,
    setFloorPlan,
    setActiveTool,
    addNode,
    addPipe,
    addRadiator,
    updateRadiator,
    addCollector,
    updateCollector,
    setBoiler,
    setSettings
  } = useNetworkStore();
  const [uploading, setUploading] = useState(false);
  const [calcInProgress, setCalcInProgress] = useState(false);
  const [calcResult, setCalcResult] = useState<CalculationResponse | null>(null);

  const handleUpload = useCallback(
    async (file: File) => {
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        const response = await fetch('/api/upload_dxf', {
          method: 'POST',
          body: formData
        });
        if (!response.ok) {
          throw new Error('تعذر قراءة ملف الرسم.');
        }
        const payload: { floors: FloorPlan[] } = await response.json();
        setFloors(payload.floors);
        if (payload.floors.length > 0) {
          setFloorPlan(payload.floors[0]);
        }
      } catch (error) {
        console.error(error);
        alert('حدث خطأ أثناء استيراد الملف.');
      } finally {
        setUploading(false);
      }
    },
    [setFloors, setFloorPlan]
  );

  const handleCanvasClick = useCallback(
    (x: number, y: number) => {
      const tool = ui.activeTool;
      const baseName =
        tool === 'boiler'
          ? 'الغلاية'
          : tool === 'collector'
          ? 'جامع'
          : tool === 'radiator'
          ? 'ردياتور'
          : 'عقدة';
      const nodeId = addNode({
        name: `${baseName} ${nodes.length + 1}`,
        type: tool === 'select' ? 'junction' : tool,
        x,
        y
      });
      if (tool === 'boiler') {
        setBoiler(nodeId);
      }
      if (tool === 'radiator') {
        addRadiator({ nodeId, label: `ردياتور ${radiators.length + 1}`, powerWatts: 1200 });
      }
      if (tool === 'collector') {
        addCollector({ nodeId, label: `جامع ${collectors.length + 1}`, circuits: 2 });
      }
    },
    [ui.activeTool, addNode, nodes.length, setBoiler, addRadiator, radiators.length, addCollector, collectors.length]
  );

  const selectedFloorOptions = useMemo(
    () =>
      floors.map((floor) => (
        <option value={floor.id} key={floor.id}>
          {floor.name}
        </option>
      )),
    [floors]
  );

  const handlePipeCreate = useCallback(() => {
    if (nodes.length < 2) {
      alert('أضف عقدتين على الأقل قبل إنشاء خط.');
      return;
    }
    const start = prompt('معرف العقدة الابتدائية؟');
    const end = prompt('معرف العقدة النهائية؟');
    if (!start || !end) return;
    if (!nodes.find((node) => node.id === start) || !nodes.find((node) => node.id === end)) {
      alert('المعرفات غير صحيحة.');
      return;
    }
    const level = window.confirm('هل الخط رئيسي؟ اضغط موافق للنعم / إلغاء للفرعي') ? 'main' : 'branch';
    const lengthDefault = Math.hypot(
      nodes.find((n) => n.id === start)!.x - nodes.find((n) => n.id === end)!.x,
      nodes.find((n) => n.id === start)!.y - nodes.find((n) => n.id === end)!.y
    );
    const length = Number(prompt('طول الخط (متر):', (lengthDefault * 10).toFixed(2)));
    addPipe({ start, end, circuit: 'supply', length: Number.isFinite(length) ? length : 5, level, insulation: true });
  }, [nodes, addPipe]);

  const handleRadiatorUpdate = useCallback(
    (radiator: Radiator, field: keyof Radiator, value: string) => {
      if (field === 'powerWatts') {
        updateRadiator(radiator.id, { powerWatts: Number(value) });
      } else if (field === 'label') {
        updateRadiator(radiator.id, { label: value });
      } else if (field === 'designRoom') {
        updateRadiator(radiator.id, { designRoom: value });
      }
    },
    [updateRadiator]
  );

  const handleCollectorUpdate = useCallback(
    (collectorId: string, circuits: number) => {
      updateCollector(collectorId, { circuits });
    },
    [updateCollector]
  );

  const runCalculation = useCallback(async () => {
    if (!floorPlan) {
      alert('اختر طابقًا أولًا.');
      return;
    }
    if (!boilerNodeId) {
      alert('حدد عقدة الغلاية قبل الحساب.');
      return;
    }
    setCalcInProgress(true);
    try {
      const response = await fetch('/api/calculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          floorId: floorPlan.id,
          nodes,
          pipes,
          radiators,
          collectors,
          boilerNodeId,
          settings
        })
      });
      if (!response.ok) {
        throw new Error('فشل الحساب');
      }
      const payload: CalculationResponse = await response.json();
      setCalcResult(payload);
    } catch (error) {
      console.error(error);
      alert('حدث خطأ أثناء إجراء الحساب.');
    } finally {
      setCalcInProgress(false);
    }
  }, [floorPlan, boilerNodeId, nodes, pipes, radiators, collectors, settings]);

  return (
    <main className="mx-auto flex min-h-screen max-w-7xl flex-col gap-8 px-4 py-8 lg:px-8">
      <header className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-bold text-slate-900">منصة تصميم شبكات التدفئة</h1>
        <p className="mt-2 max-w-3xl text-sm text-slate-600">
          استورد المخطط المعماري، أنشئ شبكة الأنابيب والردياتورات يدويًا، ثم احصل على الحسابات الهيدروليكية وتقارير المواد والمضخات المقترحة.
        </p>
      </header>

      <section className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-4">
          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">1. استيراد ملف DXF/DWG</h2>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-300 px-3 py-1 text-sm font-medium text-slate-700 hover:bg-slate-50">
                {uploading ? 'جار التحميل...' : 'اختر ملف'}
                <input
                  type="file"
                  accept=".dxf,.DXF,.dwg,.DWG"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      void handleUpload(file);
                    }
                  }}
                  disabled={uploading}
                />
              </label>
            </div>
            {floors.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-700">
                <span>الطابق النشط</span>
                <select
                  value={floorPlan?.id ?? ''}
                  onChange={(event) => {
                    const nextFloor = floors.find((floor) => floor.id === event.target.value);
                    setFloorPlan(nextFloor);
                  }}
                  className="rounded-full border border-slate-300 px-4 py-1"
                >
                  {selectedFloorOptions}
                </select>
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">2. رسم الشبكة</h2>
              <div className="flex gap-2">
                {(Object.keys(toolLabels) as ActiveTool[]).map((tool) => (
                  <button
                    key={tool}
                    onClick={() => setActiveTool(tool)}
                    className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                      ui.activeTool === tool
                        ? 'bg-blue-600 text-white shadow'
                        : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {toolLabels[tool]}
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-2 text-sm text-slate-500">
              انقر داخل مساحة الرسم لإضافة العقد. يتم إنشاء معرف تلقائي ويمكن تعديل الاسم أو القدرة الحرارية لاحقًا.
            </p>
            <div className="mt-4 h-[480px] overflow-hidden rounded-2xl border border-dashed border-slate-300">
              <FloorPlanCanvas floorPlan={floorPlan} nodes={nodes} pipes={pipes} onCanvasClick={handleCanvasClick} />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                onClick={handlePipeCreate}
                className="rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-emerald-700"
              >
                + إضافة خط أنابيب
              </button>
              <button
                onClick={() => downloadBase64File(calcResult?.excelReport ?? '', 'network.xlsx',
                  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}
                className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                disabled={!calcResult}
              >
                تنزيل Excel (آخر حساب)
              </button>
              <button
                onClick={() => downloadBase64File(calcResult?.pdfReport ?? '', 'summary.pdf', 'application/pdf')}
                className="rounded-full border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                disabled={!calcResult}
              >
                تنزيل PDF
              </button>
            </div>
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <h2 className="text-lg font-semibold">3. إعدادات التصميم</h2>
            <div className="mt-3 space-y-3 text-sm text-slate-700">
              <label className="flex items-center justify-between gap-3">
                <span>ΔT التصميم (°C)</span>
                <input
                  type="number"
                  className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right"
                  value={settings.deltaT}
                  onChange={(event) => setSettings({ deltaT: Number(event.target.value) })}
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span>درجة حرارة الإمداد (°C)</span>
                <input
                  type="number"
                  className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right"
                  value={settings.supplyTemperature}
                  onChange={(event) =>
                    setSettings({ supplyTemperature: Number(event.target.value) })
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span>درجة حرارة الرجوع (°C)</span>
                <input
                  type="number"
                  className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right"
                  value={settings.returnTemperature}
                  onChange={(event) =>
                    setSettings({ returnTemperature: Number(event.target.value) })
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span>خشونة الأنابيب (μm)</span>
                <input
                  type="number"
                  className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right"
                  value={settings.roughnessMicrons}
                  onChange={(event) =>
                    setSettings({ roughnessMicrons: Number(event.target.value) })
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                <span>نوع الأنابيب</span>
                <select
                  value={settings.pipeSeries}
                  onChange={(event) => setSettings({ pipeSeries: event.target.value as any })}
                  className="rounded-lg border border-slate-300 px-3 py-1"
                >
                  <option value="pex">PEX</option>
                  <option value="copper">نحاس</option>
                  <option value="iso">ISO - فولاذ</option>
                </select>
              </label>
            </div>
          </div>

          <div className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
            <h2 className="text-lg font-semibold">4. الردياتورات والحوامل</h2>
            <div className="mt-3 space-y-4">
              {radiators.map((radiator) => (
                <div key={radiator.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <input
                      className="w-36 rounded-lg border border-slate-300 px-2 py-1"
                      value={radiator.label}
                      onChange={(event) => handleRadiatorUpdate(radiator, 'label', event.target.value)}
                    />
                    <span className="text-xs text-slate-400">{radiator.nodeId}</span>
                  </div>
                  <label className="mt-2 flex items-center justify-between gap-2">
                    <span>القدرة (W)</span>
                    <input
                      type="number"
                      className="w-24 rounded-lg border border-slate-300 px-2 py-1 text-right"
                      value={radiator.powerWatts}
                      onChange={(event) => handleRadiatorUpdate(radiator, 'powerWatts', event.target.value)}
                    />
                  </label>
                  <label className="mt-2 flex items-center justify-between gap-2">
                    <span>الغرفة</span>
                    <input
                      className="w-28 rounded-lg border border-slate-300 px-2 py-1"
                      value={radiator.designRoom ?? ''}
                      onChange={(event) => handleRadiatorUpdate(radiator, 'designRoom', event.target.value)}
                    />
                  </label>
                </div>
              ))}
              {collectors.map((collector) => (
                <div key={collector.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium">{collector.label}</span>
                    <span className="text-xs text-slate-400">{collector.nodeId}</span>
                  </div>
                  <label className="mt-2 flex items-center justify-between gap-2">
                    <span>عدد الدوائر</span>
                    <input
                      type="number"
                      className="w-20 rounded-lg border border-slate-300 px-2 py-1 text-right"
                      value={collector.circuits}
                      onChange={(event) =>
                        handleCollectorUpdate(collector.id, Number(event.target.value))
                      }
                    />
                  </label>
                </div>
              ))}
              {radiators.length === 0 && (
                <p className="text-sm text-slate-500">
                  أضف ردياتورًا من خلال أداة الرسم، ثم حدّث القدرة لكل وحدة حسب الحاجة.
                </p>
              )}
            </div>
          </div>

          <button
            onClick={runCalculation}
            disabled={calcInProgress}
            className="w-full rounded-full bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-400"
          >
            {calcInProgress ? 'جاري الحساب...' : 'تنفيذ الحساب الهيدروليكي'}
          </button>
        </aside>
      </section>

      <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="text-lg font-semibold">5. نتائج الحساب</h2>
        {!calcResult && <p className="mt-2 text-sm text-slate-500">نفّذ الحساب لعرض النتائج.</p>}
        {calcResult && (
          <div className="mt-4 grid gap-6">
            <div className="rounded-2xl border border-slate-200 p-4">
              <h3 className="text-md font-semibold">ملخص التدفقات</h3>
              <div className="mt-2 grid gap-4 md:grid-cols-2 lg:grid-cols-3 text-sm text-slate-700">
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">التدفق الإجمالي</div>
                  <div className="text-lg font-semibold">{calcResult.totalFlowLph.toFixed(0)} لتر/ساعة</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">المسار الأسوأ</div>
                  <div className="text-lg font-semibold">{calcResult.worstPath.headLossPa.toFixed(1)} Pa</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-xs text-slate-500">التدفق في المسار الأسوأ</div>
                  <div className="text-lg font-semibold">{calcResult.worstPath.flowLph.toFixed(0)} لتر/ساعة</div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 p-4">
              <h3 className="mb-3 text-md font-semibold">اختيارات المضخة المقترحة</h3>
              <div className="grid gap-3 text-sm md:grid-cols-2">
                {calcResult.pumpOptions.map((pump) => (
                  <div key={pump.name} className="rounded-xl border border-slate-200 p-3">
                    <div className="font-semibold text-slate-800">{pump.name}</div>
                    <div className="text-xs text-slate-500">{pump.model}</div>
                    <div className="mt-2 text-slate-600">
                      <div>التدفق الأقصى: {pump.maxFlowM3h.toFixed(1)} م³/ساعة</div>
                      <div>الضغط الأقصى: {pump.maxHeadKpa.toFixed(1)} kPa</div>
                    </div>
                  </div>
                ))}
                {calcResult.pumpOptions.length === 0 && (
                  <p className="text-slate-500">لا يوجد مضخات مناسبة في قاعدة البيانات.</p>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 p-4">
              <h3 className="text-md font-semibold">قائمة المواد (BOM)</h3>
              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="text-xs uppercase tracking-wide text-slate-500">
                      <th className="border-b border-slate-200 px-3 py-2">العنصر</th>
                      <th className="border-b border-slate-200 px-3 py-2">الوصف</th>
                      <th className="border-b border-slate-200 px-3 py-2">الكمية</th>
                      <th className="border-b border-slate-200 px-3 py-2">الوحدة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {calcResult.bom.map((item, index) => (
                      <tr key={`${item.item}-${index}`} className="text-slate-700">
                        <td className="border-b border-slate-100 px-3 py-2">{item.item}</td>
                        <td className="border-b border-slate-100 px-3 py-2">{item.description}</td>
                        <td className="border-b border-slate-100 px-3 py-2">{item.quantity.toFixed(2)}</td>
                        <td className="border-b border-slate-100 px-3 py-2">{item.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <LookupTable nodes={nodes} pipes={pipes} radiators={radiators} />
          </div>
        )}
      </section>
    </main>
  );
}
