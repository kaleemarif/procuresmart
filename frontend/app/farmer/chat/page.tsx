"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Message = {
  role: "user" | "assistant";
  content: string;
  attachmentLabel?: string;
};

type AttachmentPayload = {
  mime_type: string;
  data: string;
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ||
  "https://procuresmart-cxx8.onrender.com";

const initialMessage: Message = {
  role: "assistant",
  content:
    "Namaste! Main Sahayak hoon. 🌾\n\nMain aapko best procurement centre choose karne, fasal (grain) ki quality check karne, aur kharid parchi samjhane mein help kar sakta hoon.\n\nAap type kar sakte hain, 🎤 bol kar pooch sakte hain, ya 📷 fasal/parchi ki photo bhej sakte hain!",
};

export default function FarmerChatPage() {
  const [messages, setMessages] = useState<Message[]>([initialMessage]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [location, setLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const [farmerId, setFarmerId] = useState<string | undefined>();
  const [bookingId, setBookingId] = useState<string | undefined>();

  // Multimodal attachment states
  const [pendingAttachment, setPendingAttachment] = useState<{
    payload: AttachmentPayload;
    label: string;
    previewUrl?: string;
  } | null>(null);
  const [isRecording, setIsRecording] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    setFarmerId(localStorage.getItem("procuresmart_farmer_id") || undefined);
    setBookingId(localStorage.getItem("procuresmart_booking_id") || undefined);
  }, []);

  const canSend = useMemo(
    () => (input.trim().length > 0 || pendingAttachment !== null) && !loading && !isRecording,
    [input, pendingAttachment, loading, isRecording]
  );

  function getLocation() {
    if (!navigator.geolocation) {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: "Aapke browser mein location access available nahi hai.",
        },
      ]);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setMessages((current) => [
          ...current,
          {
            role: "assistant",
            content:
              "✓ Location mil gayi! Ab aap crop aur quantity bata sakte hain, jaise: Wheat, 25 quintal.",
          },
        ]);
      },
      () => {
        setMessages((current) => [
          ...current,
          {
            role: "assistant",
            content:
              "Location access nahi mil paya. Recommendation ke liye location deni hogi.",
          },
        ]);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleImageSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64Data = result.split(",")[1];
      if (!base64Data) return;

      setPendingAttachment({
        payload: {
          mime_type: file.type || "image/jpeg",
          data: base64Data,
        },
        label: `📷 ${file.name}`,
        previewUrl: result,
      });
    };
    reader.readAsDataURL(file);
    event.target.value = "";
  }

  async function toggleVoiceRecording() {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || "");
          const base64Data = result.split(",")[1];
          if (!base64Data) return;

          setPendingAttachment({
            payload: {
              mime_type: audioBlob.type || "audio/webm",
              data: base64Data,
            },
            label: "🎤 Voice Note recorded",
          });
        };
        reader.readAsDataURL(audioBlob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content:
            "Microphone access nahi mil paya. Please browser permissions mein mic allow karein.",
        },
      ]);
    }
  }

  async function sendMessage(overrideText?: string) {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend && !pendingAttachment) return;
    if (loading) return;

    const currentAttachment = pendingAttachment;
    const displayContent =
      textToSend ||
      (currentAttachment?.label.startsWith("🎤")
        ? "🎤 [Voice Message]"
        : "📷 Please is photo ko check karke samjhayein.");

    const userMessage: Message = {
      role: "user",
      content: displayContent,
      attachmentLabel: currentAttachment?.label,
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput("");
    setPendingAttachment(null);
    setLoading(true);

    try {
      const apiMessages = nextMessages.map(({ role, content }) => ({
        role,
        content,
      }));

      const response = await fetch(`${API_URL}/chatbot/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: apiMessages,
          farmer_context: {
            ...(location || {}),
            farmer_id: farmerId,
            booking_id: bookingId,
          },
          attachments: currentAttachment ? [currentAttachment.payload] : undefined,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Sahayak request failed");
      }

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: data.message,
        },
      ]);
    } catch {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          content:
            "Sorry, abhi verified procurement information fetch nahi ho pa rahi hai. Please thodi der baad try karein.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-screen max-w-3xl flex-col">
        <header className="border-b bg-white px-5 py-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-green-700">
                ProcureSmart
              </p>
              <h1 className="text-xl font-bold text-slate-900">
                Sahayak AI
              </h1>
              <p className="text-sm text-slate-500">
                Multimodal procurement, crop quality & slip assistant
              </p>
            </div>
            <div className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
              Gemini Powered
            </div>
          </div>
        </header>

        <section className="flex-1 space-y-4 overflow-y-auto px-4 py-5">
          {messages.map((message, index) => (
            <div
              key={`${message.role}-${index}`}
              className={`flex ${
                message.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm ${
                  message.role === "user"
                    ? "rounded-br-md bg-green-700 text-white"
                    : "rounded-bl-md border border-slate-200 bg-white text-slate-800"
                }`}
              >
                {message.attachmentLabel && (
                  <div className="mb-1.5 inline-block rounded-lg bg-black/15 px-2 py-0.5 text-xs font-medium">
                    {message.attachmentLabel}
                  </div>
                )}
                <div>{message.content}</div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500">
                Sahayak analyze aur verified data check kar raha hai…
              </div>
            </div>
          )}
        </section>

        <footer className="border-t bg-white p-4">
          {/* Quick Action Pills */}
          <div className="mb-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={getLocation}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                location
                  ? "border-green-200 bg-green-50 text-green-700"
                  : "border-slate-200 bg-slate-50 text-slate-700"
              }`}
            >
              {location ? "✓ Location ready" : "📍 Use my location"}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              📷 Scan Crop / Slip
            </button>

            <button
              type="button"
              onClick={() =>
                sendMessage("Mere paas 30 quintal Wheat hai, kaunsa centre best rahega?")
              }
              disabled={loading}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              🌾 Recommend Centre
            </button>
          </div>

          {/* Pending Photo or Audio Preview */}
          {pendingAttachment && (
            <div className="mb-3 flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-3 py-2 text-xs text-green-800">
              <div className="flex items-center gap-2">
                {pendingAttachment.previewUrl && (
                  <img
                    src={pendingAttachment.previewUrl}
                    alt="Preview"
                    className="h-10 w-10 rounded-lg object-cover"
                  />
                )}
                <span className="font-medium">{pendingAttachment.label}</span>
              </div>
              <button
                type="button"
                onClick={() => setPendingAttachment(null)}
                className="font-semibold text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
          )}

          {/* Hidden Camera / Image Input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleImageSelect}
            className="hidden"
          />

          <div className="flex gap-2">
            <button
              type="button"
              onClick={toggleVoiceRecording}
              disabled={loading}
              title="Voice Note"
              className={`rounded-xl border px-3.5 py-3 text-sm font-semibold transition ${
                isRecording
                  ? "animate-pulse border-red-300 bg-red-600 text-white"
                  : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              {isRecording ? "⏹ Stop" : "🎤"}
            </button>

            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") sendMessage();
              }}
              placeholder={
                isRecording
                  ? "Bolte rahiye… Stop dabayein"
                  : "Boliye ya likhiye (jaise: 25 quintal gehu)…"
              }
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-green-600"
              disabled={loading || isRecording}
            />
            <button
              type="button"
              onClick={() => sendMessage()}
              disabled={!canSend}
              className="rounded-xl bg-green-700 px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
          </div>

          <p className="mt-2 text-center text-[11px] text-slate-400">
            Prototype data is synthetic. Sahayak uses HistGradientBoosting ML & Gemini AI.
          </p>
        </footer>
      </div>
    </main>
  );
}
