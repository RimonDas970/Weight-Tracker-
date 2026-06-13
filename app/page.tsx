"use client";

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { kv, type WeightEntry } from "@/lib/kv";
import { auth, loginWithGoogle, logout } from "@/lib/firebase";
import { onAuthStateChanged, User } from "firebase/auth";
import {
  startOfDay,
  subDays,
  addDays,
  isSameDay,
  format,
  parseISO,
} from "date-fns";
import { Plus, Activity, Crosshair, AlertTriangle } from "lucide-react";

const toDateTimeLocalFormat = (d: Date) => {
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export default function Page() {
  const [user, setUser] = useState<User | null>(null);
  const [entries, setEntries] = useState<WeightEntry[]>([]);
  const [timeRange, setTimeRange] = useState<"7D" | "30D">("7D");
  const [visibleLedgerCount, setVisibleLedgerCount] = useState(30);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newWeightInput, setNewWeightInput] = useState<string>("");
  const [selectedDatetime, setSelectedDatetime] = useState<string>("");
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);

  // Roast State
  const [isRoastProtocolActive, setIsRoastProtocolActive] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (u) {
        kv.get().then(setEntries);
      } else {
        setEntries([]);
      }
    });
    return () => unsub();
  }, []);

  const generateChartData = (ent: WeightEntry[], days: number) => {
    const end = startOfDay(new Date());
    const start = startOfDay(subDays(end, days - 1));

    const data = [];
    const sorted = [...ent].sort(
      (a, b) =>
        new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    let lastKnownWeight = 0;
    const earlierEntries = sorted.filter(
      (e) => startOfDay(new Date(e.timestamp)).getTime() < start.getTime(),
    );
    if (earlierEntries.length > 0) {
      lastKnownWeight = earlierEntries[earlierEntries.length - 1].weight;
    } else if (sorted.length > 0) {
      lastKnownWeight = sorted[0].weight;
    }

    for (let i = 0; i < days; i++) {
      const currentDate = addDays(start, i);
      const existing = sorted.find((e) =>
        isSameDay(startOfDay(new Date(e.timestamp)), currentDate),
      );

      if (existing) {
        lastKnownWeight = existing.weight;
      }

      data.push({
        date: format(currentDate, "MMM dd"),
        weight: lastKnownWeight > 0 ? lastKnownWeight : null, // Keep null if no initial data
      });
    }
    return data;
  };

  const chartData = generateChartData(entries, timeRange === "7D" ? 7 : 30);

  const handleAddWeight = async () => {
    const parsed = parseFloat(newWeightInput);
    if (isNaN(parsed) || parsed <= 0) return;

    const dateObj = new Date(selectedDatetime || Date.now());
    if (isNaN(dateObj.getTime())) return;

    if (parsed > 100.0) {
      setIsRoastProtocolActive(true);
      await kv.saveEntry(100.0, dateObj, editingEntryId || undefined);
    } else {
      await kv.saveEntry(parsed, dateObj, editingEntryId || undefined);
    }
    setIsModalOpen(false);
    setNewWeightInput("");
    setEditingEntryId(null);
    kv.get().then(setEntries);
  };

  const handleDeleteWeight = async () => {
    if (editingEntryId) {
      await kv.deleteEntry(editingEntryId);
      setIsModalOpen(false);
      setNewWeightInput("");
      setEditingEntryId(null);
      kv.get().then(setEntries);
    }
  };

  const clickToEdit = (entry: WeightEntry) => {
    setEditingEntryId(entry.timestamp);
    setNewWeightInput(entry.weight.toString());
    setSelectedDatetime(toDateTimeLocalFormat(new Date(entry.timestamp)));
    setIsModalOpen(true);
  };

  const openNewModal = () => {
    setEditingEntryId(null);
    setNewWeightInput("");
    setSelectedDatetime(toDateTimeLocalFormat(new Date()));
    setIsModalOpen(true);
  };

  // Prevent multiple decimals
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value;
    // Allow numbers and 1 dot
    if (/^\d*\.?\d{0,1}$/.test(val)) {
      setNewWeightInput(val);
    }
  };

  const renderTargetGauge = () => {
    let percentage = 0;
    const parsed = parseFloat(newWeightInput);
    if (!isNaN(parsed)) {
      percentage = Math.min((parsed / 100) * 100, 100);
    }

    return (
      <div className="relative w-8 h-48 bg-zinc-900 rounded-full border border-white/10 overflow-hidden flex items-end justify-center">
        <motion.div
          initial={{ height: 0 }}
          animate={{ height: `${percentage}%` }}
          transition={{ type: "spring", stiffness: 100, damping: 20 }}
          className={`w-full bg-gradient-to-t ${parsed > 100 ? "from-red-600 to-red-400" : "from-green-600 to-green-400"}`}
        />
        <div className="absolute inset-0 bg-white/5 shadow-[inset_0_0_12px_rgba(255,255,255,0.1)] rounded-full pointer-events-none" />
      </div>
    );
  };

  const reversedEntries = [...entries].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );
  const paginatedEntries = reversedEntries.slice(0, visibleLedgerCount);

  return (
    <div className="min-h-[100dvh] flex flex-col relative pb-24">
      {/* Roast Protocol Overlay */}
      <AnimatePresence>
        {isRoastProtocolActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/90 backdrop-blur-3xl overflow-hidden"
          >
            <div
              className="absolute inset-0 bg-red-900/50 animate-pulse pointer-events-none"
              style={{
                animationDuration: "0.2s",
                animationIterationCount: "infinite",
              }}
            />
            <div className="absolute inset-0 bg-[url('https://picsum.photos/800/800?grayscale')] mix-blend-overlay opacity-10" />
            <motion.div
              initial={{ scale: 0.9, y: 50 }}
              animate={{ scale: 1, y: 0 }}
              className="relative z-10 bg-[#ef4444]/10 border border-[#ef4444]/40 backdrop-blur-2xl p-8 rounded-3xl text-center max-w-sm w-full flex flex-col items-center gap-6"
            >
              <AlertTriangle className="w-16 h-16 text-[#ef4444] animate-bounce" />
              <h1 className="text-xl font-mono text-[#ef4444] uppercase tracking-tighter font-bold">
                FATAL ERROR: CAPACITY_EXCEEDED
              </h1>
              <p className="font-mono text-white text-[13px]">
                YOU ARE TOO FAT. GET BACK TO WORKOUT.
              </p>
              <p className="text-[10px] text-red-500/50 font-mono uppercase tracking-widest mt-2">
                Scale capped at 100.0kg.
              </p>
              <button
                onClick={() => setIsRoastProtocolActive(false)}
                className="w-full bg-[#ef4444]/20 hover:bg-[#ef4444]/40 border border-[#ef4444]/50 text-red-100 font-mono py-4 rounded-xl transition-colors active:scale-95 uppercase tracking-widest text-xs"
              >
                Acknowledge
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <header className="px-8 pt-8 pb-4 flex justify-between items-end z-10 relative">
        <div>
          <p className="text-[10px] font-mono text-[#22c55e] uppercase tracking-widest mb-1 font-bold">
            System Active // v2.4.0
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-white font-sans">
            Weight Velocity
          </h1>
        </div>
        <div className="flex flex-col items-end">
          {user ? (
            <button
              onClick={logout}
              className="text-[10px] font-mono uppercase bg-red-500/10 text-red-400 px-3 py-1 rounded-full border border-red-500/20 hover:bg-red-500/20 transition-all"
            >
              Logout
            </button>
          ) : (
            <button
              onClick={loginWithGoogle}
              className="text-[10px] font-mono uppercase bg-[#22c55e]/10 text-[#22c55e] px-3 py-1 rounded-full border border-[#22c55e]/20 hover:bg-[#22c55e]/20 transition-all"
            >
              Login to Sync
            </button>
          )}
        </div>
      </header>

      {!user && (
        <div className="mx-4 mb-4 p-4 rounded-xl border border-[#22c55e]/20 bg-[#22c55e]/5 text-center">
          <p className="font-mono text-xs text-[#22c55e]">
            You are currently offline. Login to persist your records to the
            cloud.
          </p>
        </div>
      )}

      <main className="flex-1 flex flex-col gap-0 z-10 relative">
        {/* Top Section: Chart */}
        <section className="px-4 relative z-10">
          <div className="bg-white/5 border border-white/10 backdrop-blur-xl rounded-2xl p-4 h-[240px] relative overflow-hidden flex flex-col">
            <div className="flex justify-between items-center mb-6">
              <div className="flex gap-2 items-center">
                <div className="h-2 w-2 rounded-full bg-[#22c55e] animate-pulse"></div>
                <span className="text-xs font-mono font-bold">LIVE_FEED</span>
              </div>
              <div className="flex bg-black/40 rounded-full p-1 border border-white/10">
                <button
                  onClick={() => setTimeRange("7D")}
                  className={`px-3 py-1 text-[10px] font-mono rounded-full font-bold transition-all ${timeRange === "7D" ? "bg-[#22c55e] text-black" : "text-white/50"}`}
                >
                  7D
                </button>
                <button
                  onClick={() => setTimeRange("30D")}
                  className={`px-3 py-1 text-[10px] font-mono rounded-full font-bold transition-all ${timeRange === "30D" ? "bg-[#22c55e] text-black" : "text-white/50"}`}
                >
                  30D
                </button>
              </div>
            </div>

            <div className="flex-1 w-full -mx-4 -mb-4 relative">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chartData}
                  margin={{ top: 10, right: 0, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient
                      id="colorWeight"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop offset="0%" stopColor="#22c55e" stopOpacity={1} />
                      <stop offset="100%" stopColor="#22c55e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="date"
                    stroke="#52525b"
                    fontSize={9}
                    tickLine={false}
                    axisLine={false}
                    minTickGap={20}
                    tickFormatter={(val) => {
                      const parts = val.split(" ");
                      return parts.length > 1 ? parts[1] : val;
                    }}
                    dy={10}
                  />
                  <YAxis domain={["auto", "auto"]} hide={true} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090b",
                      borderColor: "rgba(255,255,255,0.1)",
                      borderRadius: "12px",
                      fontFamily: "var(--font-mono)",
                    }}
                    itemStyle={{ color: "#22c55e" }}
                    formatter={(value: any) => [
                      typeof value === "number"
                        ? `${value.toFixed(1)} kg`
                        : value,
                      "Weight",
                    ]}
                    labelStyle={{ color: "#a1a1aa" }}
                  />
                  <Area
                    type="monotone"
                    dataKey="weight"
                    stroke="#22c55e"
                    strokeWidth={1.5}
                    fillOpacity={0.1}
                    fill="url(#colorWeight)"
                    isAnimationActive={true}
                    connectNulls={true}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        {/* Middle Section: Action */}
        <section className="px-4 py-6 flex justify-center sticky top-0 z-20">
          <button
            onClick={openNewModal}
            className="w-full bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur-md text-white py-4 rounded-2xl flex items-center justify-center gap-3 transition-all cursor-pointer shadow-lg active:scale-[0.98]"
          >
            <div className="w-6 h-6 rounded-full border border-[#22c55e] flex items-center justify-center text-[#22c55e]">
              <span className="text-xl font-light">+</span>
            </div>
            <span className="font-mono text-sm tracking-widest font-bold uppercase">
              Add New Weight
            </span>
          </button>
        </section>

        {/* Bottom Section: Ledger */}
        <section className="flex-1 px-4 overflow-hidden flex flex-col z-10 relative">
          <div className="flex justify-between items-center mb-4 px-2">
            <h2 className="text-[11px] font-mono uppercase tracking-[0.2em] opacity-50">
              Historical Timeline Ledger
            </h2>
            <span className="text-[10px] font-mono text-[#22c55e]">
              Avg:{" "}
              {entries.length > 0
                ? (
                    entries.reduce((acc, curr) => acc + curr.weight, 0) /
                    entries.length
                  ).toFixed(1)
                : "0.0"}
              kg
            </span>
          </div>

          <div className="space-y-3">
            {paginatedEntries.length === 0 ? (
              <div className="py-8 text-center text-zinc-600 font-mono text-[10px] uppercase tracking-widest border border-dashed border-white/10 rounded-xl">
                No signals recorded.
              </div>
            ) : (
              paginatedEntries.map((entry, idx) => {
                const dateObj = new Date(entry.timestamp);
                const isMaxed = entry.weight >= 100;
                const pct = Math.min((entry.weight / 100) * 100, 100);

                return (
                  <div
                    key={idx}
                    onClick={() => clickToEdit(entry)}
                    className={`bg-white/[0.03] border border-white/[0.05] rounded-xl p-3 flex flex-col gap-2 cursor-pointer hover:bg-white/[0.08] active:scale-[0.98] transition-all ${idx > 10 ? "opacity-50" : ""}`}
                  >
                    <div className="flex justify-between items-center">
                      <span
                        className={`text-[10px] font-mono uppercase ${isMaxed ? "text-red-400 font-bold opacity-100" : "opacity-60"}`}
                      >
                        {isMaxed
                          ? "CAPACITY_EXCEEDED"
                          : format(dateObj, "MMM dd, hh:mm a")}
                      </span>
                      <span className="text-sm font-mono text-white">
                        {entry.weight.toFixed(1)}{" "}
                        <span className="text-[10px] opacity-40">KG</span>
                      </span>
                    </div>

                    <div className="h-1.5 w-full bg-black/40 rounded-full overflow-hidden">
                      <div
                        className={`h-full ${isMaxed ? "bg-[#ef4444] shadow-[0_0_8px_rgba(239,68,68,0.4)]" : "bg-[#22c55e] shadow-[0_0_8px_rgba(34,197,94,0.4)]"}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {reversedEntries.length > paginatedEntries.length && (
            <button
              onClick={() => setVisibleLedgerCount((prev) => prev + 30)}
              className="w-full mt-4 py-3 text-[10px] font-mono text-white/30 uppercase tracking-widest border border-dashed border-white/10 rounded-xl hover:bg-white/5 active:scale-95 transition-all"
            >
              Load 30 Earlier Nodes
            </button>
          )}
        </section>
      </main>

      {/* Floating Liquid Gauge (Decorative) */}
      <div className="fixed bottom-8 right-8 w-12 h-32 bg-black/40 border border-white/10 rounded-full overflow-hidden hidden pointer-events-none z-0 lg:block opacity-50">
        <div
          className="absolute bottom-0 w-full bg-[#22c55e]/30 transition-all duration-1000"
          style={{
            height:
              entries.length > 0
                ? `${Math.min((entries[entries.length - 1].weight / 100) * 100, 100)}%`
                : "0%",
          }}
        >
          <div className="absolute top-0 w-full h-4 bg-[#22c55e] blur-sm"></div>
        </div>
      </div>

      {/* Bottom Sheet Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <>
            {/* Dimmed Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
            />

            {/* Sheet Body */}
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="fixed bottom-0 left-0 right-0 z-50 bg-[#09090b]/95 backdrop-blur-2xl border-t border-white/10 rounded-t-[2.5rem] p-8 pb-[max(2rem,env(safe-area-inset-bottom))] shadow-[0_-10px_40px_rgba(0,0,0,0.5)]"
            >
              {/* Pull Tab */}
              <div className="w-12 h-1.5 bg-zinc-700/50 rounded-full mx-auto mb-8" />

              <div className="flex items-center justify-between mb-8">
                <h3 className="text-xl font-bold flex items-center gap-2">
                  <Crosshair className="w-5 h-5 text-[#22c55e]" />
                  {editingEntryId ? "Edit Record" : "Target Calibrate"}
                </h3>
                {editingEntryId ? (
                  <button
                    onClick={handleDeleteWeight}
                    className="text-red-400 font-mono text-xs px-3 py-1 bg-red-400/10 rounded-full hover:bg-red-400/20 active:scale-95 transition-all outline-none"
                  >
                    DELETE
                  </button>
                ) : (
                  <span className="font-mono text-zinc-500 text-sm">
                    MAX 100.0
                  </span>
                )}
              </div>

              <div className="flex gap-8 items-stretch mb-8">
                {/* Fluid Gauge */}
                {renderTargetGauge()}

                {/* Form Area */}
                <div className="flex-1 flex flex-col gap-6 justify-between">
                  <div className="flex flex-col gap-6">
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.0"
                        value={newWeightInput}
                        onChange={handleInputChange}
                        className="w-full bg-transparent border-b-2 border-white/10 focus:border-[#22c55e] text-5xl font-mono py-2 outline-none transition-colors text-white placeholder-white/20"
                      />
                      <span className="absolute right-0 bottom-4 text-white/50 font-mono text-xl">
                        kg
                      </span>
                    </div>

                    <div className="flex flex-col gap-2">
                      <label className="text-[10px] font-mono text-[#22c55e] uppercase tracking-widest font-bold">
                        Local Time (IST)
                      </label>
                      <input
                        type="datetime-local"
                        value={selectedDatetime}
                        onChange={(e) => setSelectedDatetime(e.target.value)}
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-3 text-white font-mono text-sm outline-none focus:border-[#22c55e] transition-colors"
                      />
                    </div>
                  </div>

                  <button
                    onClick={handleAddWeight}
                    disabled={
                      !newWeightInput || parseFloat(newWeightInput) <= 0
                    }
                    className="w-full bg-[#22c55e] hover:bg-[#1ea34d] text-black font-bold py-4 rounded-2xl disabled:opacity-30 transition-all font-mono tracking-widest active:scale-95 uppercase"
                  >
                    {editingEntryId ? "UPDATE" : "COMMIT"}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
