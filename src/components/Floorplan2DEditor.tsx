'use client';

import React, { useRef, useState } from 'react';
import { DesignHistorySnapshot, useDesignerStore } from '@/store/useDesignerStore';
import { MATERIAL_CATALOG } from '@/data/catalog';
import { getPolygonAreaCm2, getWallLengthCm } from '@/utils/calculator';
import { ZoomIn, ZoomOut, RotateCcw, Ruler } from 'lucide-react';

export default function Floorplan2DEditor() {
  const {
    corners,
    walls,
    rooms,
    furnitures,
    activeTool,
    selectedElement,
    floorplanImageUrl,
    floorplanOpacity,
    scalePxPerCm,
    setSelectedElement,
    moveCorner,
    moveFurniture,
    addWallWithCorners,
    addRoomFromPoints,
    addOpeningToWall,
    setScalePxPerCm,
    setActiveTool,
    captureDesignSnapshot,
    pushHistorySnapshot,
  } = useDesignerStore();

  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragStartSnapshotRef = useRef<DesignHistorySnapshot | null>(null);
  const didDragMoveRef = useRef<boolean>(false);

  // Viewport pan & zoom
  const [zoom, setZoom] = useState(0.75);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  // Dragging state
  const [draggingCornerId, setDraggingCornerId] = useState<string | null>(null);
  const [draggingFurnitureId, setDraggingFurnitureId] = useState<string | null>(null);

  // Drawing wall state
  const [wallStartPt, setWallStartPt] = useState<{ x: number; y: number } | null>(null);
  const [mouseWorldPt, setMouseWorldPt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Drawing room zone state (supports 2-click rectangle or multi-click polygon)
  const [roomDrawMode, setRoomDrawMode] = useState<'rect' | 'polygon'>('rect');
  const [roomDraftPts, setRoomDraftPts] = useState<Array<{ x: number; y: number }>>([]);

  // Reset draft points when switching tools
  React.useEffect(() => {
    if (activeTool !== 'draw_room') setRoomDraftPts([]);
    if (activeTool !== 'draw_wall') setWallStartPt(null);
  }, [activeTool]);

  const snapWorldPoint = (pt: { x: number; y: number }) => {
    for (const c of corners) {
      if (Math.hypot(c.x - pt.x, c.y - pt.y) <= 22) {
        return { x: c.x, y: c.y };
      }
    }
    return { x: Math.round(pt.x / 5) * 5, y: Math.round(pt.y / 5) * 5 };
  };

  // Scale calibration state
  const [calibStartPt, setCalibStartPt] = useState<{ x: number; y: number } | null>(null);
  const [calibEndPt, setCalibEndPt] = useState<{ x: number; y: number } | null>(null);
  const [realLengthInputCm, setRealLengthInputCm] = useState<string>('300');

  const clientToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const centerX = rect.width / 2 + pan.x;
    const centerY = rect.height / 2 + pan.y;
    const worldX = (clientX - rect.left - centerX) / zoom;
    const worldY = (clientY - rect.top - centerY) / zoom;
    return { x: worldX, y: worldY };
  };

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    const pt = clientToWorld(e.clientX, e.clientY);

    if (activeTool === 'draw_wall') {
      const snapped = snapWorldPoint(pt);
      if (!wallStartPt) {
        setWallStartPt(snapped);
      } else {
        addWallWithCorners(wallStartPt.x, wallStartPt.y, snapped.x, snapped.y);
        setWallStartPt(null);
      }
      return;
    }

    if (activeTool === 'draw_room') {
      const snapped = snapWorldPoint(pt);
      if (roomDrawMode === 'rect') {
        if (roomDraftPts.length === 0) {
          setRoomDraftPts([snapped]);
        } else {
          const p0 = roomDraftPts[0];
          const minX = Math.min(p0.x, snapped.x);
          const maxX = Math.max(p0.x, snapped.x);
          const minY = Math.min(p0.y, snapped.y);
          const maxY = Math.max(p0.y, snapped.y);
          if (maxX - minX >= 30 && maxY - minY >= 30) {
            addRoomFromPoints([
              { x: minX, y: minY },
              { x: maxX, y: minY },
              { x: maxX, y: maxY },
              { x: minX, y: maxY },
            ]);
          }
          setRoomDraftPts([]);
        }
      } else {
        // Polygon mode: clicking near the first vertex closes and creates the room
        if (
          roomDraftPts.length >= 3 &&
          Math.hypot(
            snapped.x - roomDraftPts[0].x,
            snapped.y - roomDraftPts[0].y
          ) <= 24
        ) {
          addRoomFromPoints(roomDraftPts);
          setRoomDraftPts([]);
        } else {
          setRoomDraftPts((prev) => [...prev, snapped]);
        }
      }
      return;
    }

    if (activeTool === 'calibrate_scale') {
      if (!calibStartPt || calibEndPt) {
        setCalibStartPt(pt);
        setCalibEndPt(null);
      } else {
        setCalibEndPt(pt);
      }
      return;
    }

    // Clicked on empty background
    if (e.target === svgRef.current || (e.target as HTMLElement).dataset.bg === 'true') {
      setSelectedElement(null);
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = clientToWorld(e.clientX, e.clientY);
    setMouseWorldPt(pt);

    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }

    if (draggingCornerId) {
      didDragMoveRef.current = true;
      moveCorner(draggingCornerId, pt.x, pt.y);
      return;
    }

    if (draggingFurnitureId) {
      didDragMoveRef.current = true;
      moveFurniture(draggingFurnitureId, pt.x, pt.y);
      return;
    }
  };

  const handleMouseUp = () => {
    if (
      (draggingCornerId || draggingFurnitureId) &&
      didDragMoveRef.current &&
      dragStartSnapshotRef.current
    ) {
      pushHistorySnapshot(dragStartSnapshotRef.current);
    }
    dragStartSnapshotRef.current = null;
    didDragMoveRef.current = false;
    setIsPanning(false);
    setDraggingCornerId(null);
    setDraggingFurnitureId(null);
  };

  const handleWallClick = (e: React.MouseEvent, wallId: string) => {
    e.stopPropagation();
    const wall = walls.find((w) => w.id === wallId);
    if (!wall) return;

    if (activeTool === 'add_door' || activeTool === 'add_window') {
      const c1 = corners.find((c) => c.id === wall.startCornerId);
      const c2 = corners.find((c) => c.id === wall.endCornerId);
      if (!c1 || !c2) return;

      const pt = clientToWorld(e.clientX, e.clientY);
      const distFromStart = Math.hypot(pt.x - c1.x, pt.y - c1.y);
      const wallLen = Math.hypot(c2.x - c1.x, c2.y - c1.y);
      const defaultWidth = activeTool === 'add_door' ? 90 : 140;
      const clampedOffset = Math.max(
        10,
        Math.min(wallLen - defaultWidth - 10, distFromStart - defaultWidth / 2)
      );

      addOpeningToWall(
        wallId,
        activeTool === 'add_door' ? 'door' : 'window',
        clampedOffset
      );
      return;
    }

    setSelectedElement({ type: 'wall', id: wallId });
  };

  const applyScaleCalibration = () => {
    if (!calibStartPt || !calibEndPt) return;
    const drawnDist = Math.hypot(
      calibEndPt.x - calibStartPt.x,
      calibEndPt.y - calibStartPt.y
    );
    const targetCm = parseFloat(realLengthInputCm);
    if (drawnDist > 5 && targetCm > 10) {
      const ratio = drawnDist / targetCm;
      setScalePxPerCm(Number((scalePxPerCm * ratio).toFixed(3)));
      setCalibStartPt(null);
      setCalibEndPt(null);
      setActiveTool('select');
    }
  };

  return (
    <div className="relative w-full h-full bg-slate-100 overflow-hidden select-none flex flex-col">
      {/* Top Floating Badge & Controls */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2 bg-white/90 backdrop-blur px-3 py-1.5 rounded-lg shadow-sm border border-slate-200 text-xs font-medium text-slate-700">
        <span className="inline-block w-2 h-2 rounded-full bg-blue-600"></span>
        <span>2D 平面格局與比例尺畫布 (單位: cm)</span>
        {activeTool !== 'select' && (
          <span className="ml-2 px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
            {activeTool === 'draw_wall' && '點擊兩點繪製新牆壁（封閉牆體將自動建立房間）'}
            {activeTool === 'draw_room' &&
              (roomDrawMode === 'rect'
                ? '劃分房間（矩形模式）：點擊左上與右下對角兩點'
                : '劃分房間（多邊形模式）：依序點擊角落，點回起點或按完成建立')}
            {activeTool === 'add_door' && '請點擊任一道牆嵌入房門'}
            {activeTool === 'add_window' && '請點擊任一道牆嵌入窗戶'}
            {activeTool === 'calibrate_scale' && '請在底圖拉出一條已知長度的基準線'}
          </span>
        )}
      </div>

      {/* Floating Sub-mode Controls for Room Zone Drawing */}
      {activeTool === 'draw_room' && (
        <div className="absolute top-14 left-3 z-20 flex items-center gap-2 bg-white/95 backdrop-blur px-3 py-2 rounded-xl shadow-md border border-blue-200 text-xs">
          <button
            type="button"
            onClick={() => {
              setRoomDrawMode('rect');
              setRoomDraftPts([]);
            }}
            className={`px-2.5 py-1 rounded-lg font-bold transition ${
              roomDrawMode === 'rect'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            快速矩形框 (2點)
          </button>
          <button
            type="button"
            onClick={() => {
              setRoomDrawMode('polygon');
              setRoomDraftPts([]);
            }}
            className={`px-2.5 py-1 rounded-lg font-bold transition ${
              roomDrawMode === 'polygon'
                ? 'bg-blue-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            自由多邊形 (L型/不規則)
          </button>
          {roomDrawMode === 'polygon' && roomDraftPts.length >= 3 && (
            <button
              type="button"
              onClick={() => {
                addRoomFromPoints(roomDraftPts);
                setRoomDraftPts([]);
              }}
              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              完成建立房間 ({roomDraftPts.length} 點)
            </button>
          )}
          {roomDraftPts.length > 0 && (
            <button
              type="button"
              onClick={() => setRoomDraftPts([])}
              className="px-2 py-1 rounded-lg text-slate-500 hover:bg-slate-100 font-semibold"
            >
              清除重劃
            </button>
          )}
        </div>
      )}

      {/* Zoom Controls */}
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1 bg-white/90 backdrop-blur p-1 rounded-lg shadow-sm border border-slate-200">
        <button
          onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
          className="p-1.5 hover:bg-slate-100 rounded text-slate-700"
          title="放大"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <span className="px-2 text-xs font-mono text-slate-600">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.15).toFixed(2))))}
          className="p-1.5 hover:bg-slate-100 rounded text-slate-700"
          title="縮小"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={() => {
            setZoom(0.75);
            setPan({ x: 0, y: 0 });
          }}
          className="p-1.5 hover:bg-slate-100 rounded text-slate-700"
          title="置中重置"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Scale Calibration Modal Popover */}
      {activeTool === 'calibrate_scale' && calibStartPt && calibEndPt && (
        <div className="absolute top-14 left-3 z-20 bg-white p-3.5 rounded-xl shadow-lg border border-blue-200 w-72">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-900 mb-2">
            <Ruler className="w-4 h-4 text-blue-600" />
            <span>設定平面底圖比例尺</span>
          </div>
          <p className="text-xs text-slate-600 mb-2">
            請輸入剛剛拉出的紅線在實際房間中的真實長度（公分）：
          </p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              value={realLengthInputCm}
              onChange={(e) => setRealLengthInputCm(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              placeholder="例如 350"
            />
            <span className="text-xs text-slate-500 font-medium">cm</span>
          </div>
          <div className="flex justify-end gap-2 mt-3">
            <button
              onClick={() => {
                setCalibStartPt(null);
                setCalibEndPt(null);
                setActiveTool('select');
              }}
              className="px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100 rounded"
            >
              取消
            </button>
            <button
              onClick={applyScaleCalibration}
              className="px-3 py-1 text-xs bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700"
            >
              套用比例尺
            </button>
          </div>
        </div>
      )}

      {/* Main 2D SVG Canvas */}
      <svg
        ref={svgRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onWheel={(e) => {
          const delta = e.deltaY < 0 ? 0.08 : -0.08;
          setZoom((z) => Math.max(0.25, Math.min(2.2, Number((z + delta).toFixed(2)))));
        }}
        className="w-full h-full cursor-crosshair"
      >
        <defs>
          <pattern
            id="minorGrid"
            width={20 * zoom}
            height={20 * zoom}
            patternUnits="userSpaceOnUse"
          >
            <path
              d={`M ${20 * zoom} 0 L 0 0 0 ${20 * zoom}`}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="1"
            />
          </pattern>
          <pattern
            id="majorGrid"
            width={100 * zoom}
            height={100 * zoom}
            patternUnits="userSpaceOnUse"
          >
            <rect width={100 * zoom} height={100 * zoom} fill="url(#minorGrid)" />
            <path
              d={`M ${100 * zoom} 0 L 0 0 0 ${100 * zoom}`}
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="1.2"
            />
          </pattern>
        </defs>

        {/* Infinite Grid Background */}
        <rect
          data-bg="true"
          width="100%"
          height="100%"
          fill="url(#majorGrid)"
        />

        {/* World Space Group centered in viewport */}
        <g
          transform={`translate(${(svgRef.current?.clientWidth || 800) / 2 + pan.x
            }, ${(svgRef.current?.clientHeight || 600) / 2 + pan.y}) scale(${zoom})`}
        >
          {/* Uploaded 2D Floorplan Reference Image */}
          {floorplanImageUrl && (
            <image
              href={floorplanImageUrl}
              x={-450 / scalePxPerCm}
              y={-320 / scalePxPerCm}
              width={900 / scalePxPerCm}
              height={640 / scalePxPerCm}
              opacity={floorplanOpacity}
              preserveAspectRatio="xMidYMid meet"
            />
          )}

          {/* 1. Rooms Polygon Fill & Area Label */}
          {rooms.map((room) => {
            const pts = room.cornerIds
              .map((cid) => corners.find((c) => c.id === cid))
              .filter((c): c is NonNullable<typeof c> => Boolean(c));
            if (pts.length < 3) return null;

            const pointsStr = pts.map((p) => `${p.x},${p.y}`).join(' ');
            const centerX = pts.reduce((acc, p) => acc + p.x, 0) / pts.length;
            const centerY = pts.reduce((acc, p) => acc + p.y, 0) / pts.length;
            const areaPing = (
              getPolygonAreaCm2(room.cornerIds, corners) / 33057.85
            ).toFixed(1);

            const floorMat = MATERIAL_CATALOG.find(
              (m) => m.id === room.floorMaterialId
            );
            const isSelected =
              selectedElement?.type === 'room' && selectedElement.id === room.id;

            return (
              <g
                key={room.id}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedElement({ type: 'room', id: room.id });
                }}
                className="cursor-pointer"
              >
                <polygon
                  points={pointsStr}
                  fill={floorMat?.colorHex || '#E5D3B3'}
                  fillOpacity={0.55}
                  stroke={isSelected ? '#2563eb' : 'none'}
                  strokeWidth={isSelected ? 4 : 0}
                />
                <text
                  x={centerX}
                  y={centerY - 8}
                  textAnchor="middle"
                  className="fill-slate-800 font-bold text-[15px] pointer-events-none"
                >
                  {room.name}
                </text>
                <text
                  x={centerX}
                  y={centerY + 12}
                  textAnchor="middle"
                  className="fill-slate-600 font-mono text-[13px] pointer-events-none"
                >
                  {areaPing} 坪
                </text>
              </g>
            );
          })}

          {/* 2. Placed Furnitures (2D Top-Down Representation) */}
          {furnitures.map((furn) => {
            const isSelected =
              selectedElement?.type === 'furniture' &&
              selectedElement.id === furn.instanceId;
            const { width, depth } = furn.dimensionsCm;

            return (
              <g
                key={furn.instanceId}
                transform={`translate(${furn.position.x}, ${furn.position.z}) rotate(${furn.rotationYDeg})`}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  dragStartSnapshotRef.current = captureDesignSnapshot();
                  didDragMoveRef.current = false;
                  setSelectedElement({ type: 'furniture', id: furn.instanceId });
                  setDraggingFurnitureId(furn.instanceId);
                }}
                className="cursor-move"
              >
                {furn.shapeType === 'l_kitchen' ? (
                  (() => {
                    const armD = Math.min(65, depth * 0.45);
                    const armW = Math.min(65, width * 0.4);
                    const x0 = -width / 2;
                    const y0 = -depth / 2;
                    const x1 = width / 2;
                    const y1 = depth / 2;
                    const pathData = `M ${x0} ${y0} L ${x1} ${y0} L ${x1} ${y0 + armD} L ${x0 + armW} ${y0 + armD} L ${x0 + armW} ${y1} L ${x0} ${y1} Z`;
                    return (
                      <g>
                        <path
                          d={pathData}
                          fill={furn.colorHex}
                          stroke={isSelected ? '#2563eb' : '#475569'}
                          strokeWidth={isSelected ? 4 : 2}
                          strokeLinejoin="round"
                        />
                        {/* Sink on horizontal arm */}
                        <rect
                          x={x0 + armW + (width - armW) * 0.28}
                          y={y0 + 10}
                          width={Math.min(54, (width - armW) * 0.35)}
                          height={Math.max(24, armD - 20)}
                          rx={4}
                          fill="#cbd5e1"
                          stroke="#64748b"
                          strokeWidth={1.5}
                        />
                        {/* Two-burner stove on vertical arm */}
                        <circle
                          cx={x0 + armW / 2}
                          cy={y0 + armD + (depth - armD) * 0.35}
                          r={11}
                          fill="none"
                          stroke="#334155"
                          strokeWidth={2}
                        />
                        <circle
                          cx={x0 + armW / 2}
                          cy={y0 + armD + (depth - armD) * 0.7}
                          r={11}
                          fill="none"
                          stroke="#334155"
                          strokeWidth={2}
                        />
                        <text
                          x={0}
                          y={y0 + armD / 2 - 2}
                          textAnchor="middle"
                          className="fill-slate-900 font-semibold text-[11px] pointer-events-none"
                        >
                          L型流理台
                        </text>
                        <text
                          x={0}
                          y={y0 + armD / 2 + 12}
                          textAnchor="middle"
                          className="fill-slate-700 font-mono text-[10px] pointer-events-none"
                        >
                          {width}×{depth}cm
                        </text>
                      </g>
                    );
                  })()
                ) : (
                  <g>
                    <rect
                      x={-width / 2}
                      y={-depth / 2}
                      width={width}
                      height={depth}
                      rx={6}
                      fill={furn.colorHex}
                      stroke={isSelected ? '#2563eb' : '#475569'}
                      strokeWidth={isSelected ? 4 : 2}
                    />
                    {/* Direction indicator bar (backrest / headboard / back panel) */}
                    <rect
                      x={-width / 2 + 6}
                      y={-depth / 2 + 5}
                      width={width - 12}
                      height={8}
                      rx={3}
                      fill={furn.shapeType === 'tv' ? '#94a3b8' : '#334155'}
                      fillOpacity={0.35}
                    />
                    {furn.shapeType === 'washer' && (
                      <circle
                        cx={0}
                        cy={2}
                        r={Math.min(width, depth) * 0.28}
                        fill="none"
                        stroke="#64748b"
                        strokeWidth={2}
                        strokeDasharray="4 2"
                      />
                    )}
                    {furn.shapeType === 'fridge' && (
                      <line
                        x1={0}
                        y1={depth / 2 - 4}
                        x2={0}
                        y2={depth / 2 + 2}
                        stroke="#475569"
                        strokeWidth={3}
                      />
                    )}
                    {furn.shapeType === 'ac' && (
                      <g stroke="#0284c7" strokeWidth={1.8} strokeOpacity={0.75}>
                        <line x1={-width * 0.25} y1={depth / 2 + 4} x2={-width * 0.25} y2={depth / 2 + 12} />
                        <line x1={0} y1={depth / 2 + 4} x2={0} y2={depth / 2 + 14} />
                        <line x1={width * 0.25} y1={depth / 2 + 4} x2={width * 0.25} y2={depth / 2 + 12} />
                      </g>
                    )}
                    {furn.shapeType === 'massage_chair' && (
                      <g fill="rgba(15,23,42,0.16)" stroke="rgba(15,23,42,0.35)" strokeWidth={1.5}>
                        {/* Headrest & backrest */}
                        <rect x={-width * 0.32} y={-depth / 2 + 6} width={width * 0.64} height={depth * 0.2} rx={6} />
                        {/* Left & right sculpted armrests */}
                        <rect x={-width / 2 + 3} y={-depth * 0.3} width={width * 0.16} height={depth * 0.52} rx={4} />
                        <rect x={width / 2 - width * 0.16 - 3} y={-depth * 0.3} width={width * 0.16} height={depth * 0.52} rx={4} />
                        {/* Twin leg/footrest wells */}
                        <rect x={-width * 0.34} y={depth * 0.22} width={width * 0.28} height={depth * 0.22} rx={5} />
                        <rect x={width * 0.06} y={depth * 0.22} width={width * 0.28} height={depth * 0.22} rx={5} />
                      </g>
                    )}
                    {furn.shapeType === 'curtain' && (
                      <g fill="none" stroke="rgba(30,41,59,0.55)" strokeWidth={1.8}>
                        {/* Curtain rod */}
                        <line x1={-width / 2 + 2} y1={-depth * 0.25} x2={width / 2 - 2} y2={-depth * 0.25} strokeWidth={1.4} />
                        {/* Architectural wavy pleated fabric */}
                        <path
                          d={`M ${-width / 2 + 4} ${depth * 0.15} Q ${-width * 0.38} ${-depth * 0.35} ${-width * 0.26} ${depth * 0.15} T ${-width * 0.02} ${depth * 0.15} T ${width * 0.22} ${depth * 0.15} T ${width / 2 - 4} ${depth * 0.15}`}
                        />
                      </g>
                    )}
                    <text
                      x={0}
                      y={4}
                      textAnchor="middle"
                      className={`${
                        furn.shapeType === 'tv' ? 'fill-white' : 'fill-slate-900'
                      } font-semibold text-[12px] pointer-events-none`}
                    >
                      {furn.name.slice(0, 6)}
                    </text>
                    <text
                      x={0}
                      y={20}
                      textAnchor="middle"
                      className={`${
                        furn.shapeType === 'tv' ? 'fill-slate-300' : 'fill-slate-700'
                      } font-mono text-[10px] pointer-events-none`}
                    >
                      {width}×{depth}cm
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* 3. Walls & Door/Window Openings */}
          {walls.map((wall) => {
            const c1 = corners.find((c) => c.id === wall.startCornerId);
            const c2 = corners.find((c) => c.id === wall.endCornerId);
            if (!c1 || !c2) return null;

            const isSelected =
              selectedElement?.type === 'wall' && selectedElement.id === wall.id;
            const lenCm = Math.round(getWallLengthCm(wall, corners));
            const midX = (c1.x + c2.x) / 2;
            const midY = (c1.y + c2.y) / 2;
            const angleRad = Math.atan2(c2.y - c1.y, c2.x - c1.x);
            const angleDeg = (angleRad * 180) / Math.PI;

            return (
              <g key={wall.id}>
                {/* Base Wall Segment */}
                <line
                  x1={c1.x}
                  y1={c1.y}
                  x2={c2.x}
                  y2={c2.y}
                  stroke={isSelected ? '#2563eb' : '#334155'}
                  strokeWidth={wall.thicknessCm}
                  strokeLinecap="square"
                  onClick={(e) => handleWallClick(e, wall.id)}
                  className="cursor-pointer hover:opacity-90"
                />

                {/* Door & Window Openings on Wall */}
                {wall.openings.map((op) => {
                  const ux = Math.cos(angleRad);
                  const uy = Math.sin(angleRad);
                  const startX = c1.x + ux * op.offsetFromStartCm;
                  const startY = c1.y + uy * op.offsetFromStartCm;
                  const endX = startX + ux * op.widthCm;
                  const endY = startY + uy * op.widthCm;
                  const opSelected =
                    selectedElement?.type === 'opening' &&
                    selectedElement.openingId === op.id;

                  return (
                    <g
                      key={op.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedElement({
                          type: 'opening',
                          wallId: wall.id,
                          openingId: op.id,
                        });
                      }}
                      className="cursor-pointer"
                    >
                      <line
                        x1={startX}
                        y1={startY}
                        x2={endX}
                        y2={endY}
                        stroke={
                          opSelected
                            ? '#dc2626'
                            : op.type === 'door'
                              ? '#d97706'
                              : '#38bdf8'
                        }
                        strokeWidth={wall.thicknessCm + 4}
                      />
                    </g>
                  );
                })}

                {/* Dimension Label (cm) */}
                <g transform={`translate(${midX}, ${midY})`}>
                  <rect
                    x={-28}
                    y={-24}
                    width={56}
                    height={18}
                    rx={4}
                    fill="#ffffff"
                    fillOpacity={0.85}
                    stroke="#cbd5e1"
                  />
                  <text
                    x={0}
                    y={-11}
                    textAnchor="middle"
                    className="fill-slate-700 font-mono text-[11px] font-semibold pointer-events-none"
                  >
                    {lenCm}cm
                  </text>
                </g>
              </g>
            );
          })}

          {/* 4. Wall Corner Handles (Draggable) */}
          {corners.map((corner) => {
            const isSelected =
              selectedElement?.type === 'corner' &&
              selectedElement.id === corner.id;
            return (
              <circle
                key={corner.id}
                cx={corner.x}
                cy={corner.y}
                r={isSelected ? 10 : 8}
                fill={isSelected ? '#2563eb' : '#ffffff'}
                stroke="#1e293b"
                strokeWidth={3}
                onMouseDown={(e) => {
                  if (activeTool === 'draw_wall' || activeTool === 'draw_room') {
                    return; // Let SVG mouseDown handle snapping to this corner
                  }
                  e.stopPropagation();
                  dragStartSnapshotRef.current = captureDesignSnapshot();
                  didDragMoveRef.current = false;
                  setSelectedElement({ type: 'corner', id: corner.id });
                  setDraggingCornerId(corner.id);
                }}
                className="cursor-grab active:cursor-grabbing hover:fill-blue-500"
              />
            );
          })}

          {/* 5. Active Drawing Wall Preview Line */}
          {activeTool === 'draw_wall' && wallStartPt && (
            <g>
              <line
                x1={wallStartPt.x}
                y1={wallStartPt.y}
                x2={mouseWorldPt.x}
                y2={mouseWorldPt.y}
                stroke="#2563eb"
                strokeWidth={15}
                strokeDasharray="10 6"
                strokeOpacity={0.7}
              />
              <text
                x={(wallStartPt.x + mouseWorldPt.x) / 2}
                y={(wallStartPt.y + mouseWorldPt.y) / 2 - 12}
                textAnchor="middle"
                className="fill-blue-700 font-mono font-bold text-[14px]"
              >
                {Math.round(
                  Math.hypot(
                    mouseWorldPt.x - wallStartPt.x,
                    mouseWorldPt.y - wallStartPt.y
                  )
                )}{' '}
                cm
              </text>
            </g>
          )}

          {/* 5b. Active Drawing Room Zone Preview */}
          {activeTool === 'draw_room' && roomDraftPts.length > 0 && (() => {
            const snappedMouse = snapWorldPoint(mouseWorldPt);
            if (roomDrawMode === 'rect') {
              const p0 = roomDraftPts[0];
              const rx = Math.min(p0.x, snappedMouse.x);
              const ry = Math.min(p0.y, snappedMouse.y);
              const rw = Math.abs(snappedMouse.x - p0.x);
              const rh = Math.abs(snappedMouse.y - p0.y);
              const areaPing = ((rw * rh) / 33057.85).toFixed(1);
              return (
                <g>
                  <rect
                    x={rx}
                    y={ry}
                    width={rw}
                    height={rh}
                    fill="#3b82f6"
                    fillOpacity={0.22}
                    stroke="#2563eb"
                    strokeWidth={3}
                    strokeDasharray="10 6"
                  />
                  <text
                    x={rx + rw / 2}
                    y={ry + rh / 2}
                    textAnchor="middle"
                    className="fill-blue-900 font-mono font-bold text-[14px] pointer-events-none"
                  >
                    {Math.round(rw)}×{Math.round(rh)}cm ({areaPing} 坪)
                  </text>
                </g>
              );
            }

            const previewPts = [...roomDraftPts, snappedMouse];
            const ptsStr = previewPts.map((p) => `${p.x},${p.y}`).join(' ');
            return (
              <g>
                <polygon
                  points={ptsStr}
                  fill="#3b82f6"
                  fillOpacity={0.2}
                  stroke="#2563eb"
                  strokeWidth={3}
                  strokeDasharray="8 5"
                />
                {roomDraftPts.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.y}
                    r={i === 0 ? 10 : 6}
                    fill={i === 0 ? '#10b981' : '#2563eb'}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                ))}
              </g>
            );
          })()}

          {/* 6. Scale Calibration Line */}
          {activeTool === 'calibrate_scale' && calibStartPt && (
            <g>
              <line
                x1={calibStartPt.x}
                y1={calibStartPt.y}
                x2={(calibEndPt || mouseWorldPt).x}
                y2={(calibEndPt || mouseWorldPt).y}
                stroke="#dc2626"
                strokeWidth={4}
                strokeDasharray="8 4"
              />
              <circle cx={calibStartPt.x} cy={calibStartPt.y} r={7} fill="#dc2626" />
              <circle
                cx={(calibEndPt || mouseWorldPt).x}
                cy={(calibEndPt || mouseWorldPt).y}
                r={7}
                fill="#dc2626"
              />
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}

