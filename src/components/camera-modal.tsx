"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

type CameraModalProps = {
  open: boolean;
  onClose: () => void;
  onCapture: (file: File) => void;
};

export function CameraModal({ open, onClose, onCapture }: CameraModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setError(null);

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      })
      .catch(() => {
        setError("Camera could not start. Check permission, or upload a photo instead.");
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [open]);

  if (!open) return null;

  function capture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `bill-${Date.now()}.jpg`, { type: "image/jpeg" });
      streamRef.current?.getTracks().forEach((track) => track.stop());
      onCapture(file);
    }, "image/jpeg", 0.92);
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <div className="flex items-center justify-between px-4 py-3 text-white">
        <p className="text-sm font-medium">Hold the bill in the frame</p>
        <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-white/10" aria-label="Close camera">
          <X className="size-5" />
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={videoRef} autoPlay playsInline muted className="size-full object-cover" />
        <div className="pointer-events-none absolute inset-6 rounded-3xl border border-white/50 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
      </div>
      {error ? <p className="px-4 py-3 text-center text-sm text-red-200">{error}</p> : null}
      <div className="flex justify-center pb-8 pt-4">
        <button
          type="button"
          onClick={capture}
          className="inline-flex size-16 items-center justify-center rounded-full bg-white text-black shadow-lg"
          aria-label="Capture bill"
        >
          <Camera className="size-6" />
        </button>
      </div>
    </div>
  );
}
