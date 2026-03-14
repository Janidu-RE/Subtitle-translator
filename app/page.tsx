"use client";

import React, { useState, useRef, useEffect } from 'react';
import SRTParser2 from 'srt-parser-2';

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [translating, setTranslating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [timeRemaining, setTimeRemaining] = useState<string | null>(null);
  const [translatedSrtContent, setTranslatedSrtContent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const BATCH_SIZE = 150; // Increased to 150 to reduce total requests and stay well under the Gemini free tier 15 RPM limit

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
      setTranslatedSrtContent(null);
      setError(null);
      setProgress(0);
      setTimeRemaining(null);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFile = e.dataTransfer.files[0];
      if (droppedFile.name.endsWith('.srt')) {
        setFile(droppedFile);
        setTranslatedSrtContent(null);
        setError(null);
        setProgress(0);
        setTimeRemaining(null);
      } else {
        setError("Please upload a valid .srt file.");
      }
    }
  };

  const delay = (ms: number) => new Promise(res => setTimeout(res, ms));

  const translateWithGemini = async (texts: string[], maxRetries = 3): Promise<string[]> => {
    let retries = 0;
    while (true) {
      try {
        const response = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texts })
        });

        const data = await response.json();

        if (!response.ok) {
          if (response.status === 429 || response.status >= 500) {
            throw new Error(`API Error ${response.status}: ${data.error || 'Translation failed'}`);
          }
          throw new Error(data.error || 'Translation failed');
        }
        return data.translations;
      } catch (err: any) {
        retries++;
        if (retries > maxRetries || (err.message && !err.message.includes('API Error 429') && !err.message.includes('API Error 500'))) {
          throw new Error(`Failed to translate batch: ${err.message}`);
        }
        console.warn(`Translation batch failed. Retrying (${retries}/${maxRetries}) in ${retries * 5}s... Error:`, err);
        await delay(retries * 5000); // 5s, 10s, 15s exponential backoff
      }
    }
  };

  const handleTranslate = async () => {
    if (!file) return;

    setTranslating(true);
    setProgress(0);
    setError(null);
    setTranslatedSrtContent(null);
    setTimeRemaining("Calculating...");

    try {
      const startTime = Date.now();
      const text = await file.text();
      const parser = new SRTParser2();
      const srtArray = parser.fromSrt(text);

      if (srtArray.length === 0) {
        throw new Error("No parsed subtitles found in the file.");
      }

      const totalBlocks = srtArray.length;
      let translatedSrtArray = [...srtArray];

      for (let i = 0; i < totalBlocks; i += BATCH_SIZE) {
        const batch = srtArray.slice(i, i + BATCH_SIZE);
        const batchTexts = batch.map(block => block.text);

        const translatedBatchTexts = await translateWithGemini(batchTexts);

        // Map translated texts back into array
        for (let j = 0; j < batch.length; j++) {
          translatedSrtArray[i + j].text = translatedBatchTexts[j] || batch[j].text;
        }

        const processedBlocks = i + batch.length;
        setProgress(Math.round((processedBlocks / totalBlocks) * 100));

        // Calculate time remaining
        const elapsedTimeMs = Date.now() - startTime;
        const blocksPerMs = processedBlocks / (elapsedTimeMs || 1); // Avoid div by 0
        const remainingBlocks = totalBlocks - processedBlocks;
        const remainingMs = remainingBlocks / blocksPerMs;

        if (remainingMs > 0 && processedBlocks > 0) {
          const totalSeconds = Math.ceil(remainingMs / 1000);
          const minutes = Math.floor(totalSeconds / 60);
          const seconds = totalSeconds % 60;
          setTimeRemaining(`${minutes > 0 ? `${minutes}m ` : ''}${seconds}s remaining`);
        }

        // Add a slight delay to avoid rate limiting
        if (i + BATCH_SIZE < totalBlocks) {
          await delay(2500); // Increased delay between batches to respect 15 Requests Per Minute free tier limit
        }
      }

      const finalSrtString = parser.toSrt(translatedSrtArray);
      setTranslatedSrtContent(finalSrtString);

    } catch (err: any) {
      setError(err.message || "An unexpected error occurred during translation.");
    } finally {
      setTranslating(false);
      setProgress(100);
      setTimeRemaining(null);
    }
  };

  const handleDownload = () => {
    if (!translatedSrtContent || !file) return;
    const blob = new Blob([translatedSrtContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name.replace('.srt', '_sinhala.srt');
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <main className="min-h-screen relative overflow-hidden bg-slate-950 text-white font-sans flex items-center justify-center p-4">
      {/* Decorative Background Elements */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-purple-600/30 blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] rounded-full bg-blue-600/20 blur-[120px] pointer-events-none"></div>

      <div className="relative z-10 max-w-2xl w-full">
        <div className="text-center mb-10">
          <h1 className="text-5xl font-extrabold mb-4 bg-clip-text text-transparent bg-gradient-to-r from-purple-400 to-pink-600 tracking-tight">
            Subtitle Translator
          </h1>
          <p className="text-lg text-slate-400 font-light">
            Convert your English ".srt" files to Sinhala effortlessly using Gemini AI.
          </p>
        </div>

        <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-700/50 rounded-3xl p-8 shadow-2xl transition-all duration-500 hover:shadow-purple-500/10">

          {/* File Upload Area */}
          <div
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            className={`cursor-pointer border-2 border-dashed rounded-2xl p-10 flex flex-col items-center justify-center transition-all duration-300 group ${file ? 'border-purple-500 bg-purple-500/5' : 'border-slate-600 hover:border-slate-500 hover:bg-slate-800/50'}`}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              accept=".srt"
              className="hidden"
              ref={fileInputRef}
              onChange={handleFileChange}
            />

            <div className="w-16 h-16 mb-4 rounded-full bg-slate-800 flex items-center justify-center group-hover:scale-110 transition-transform duration-300">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-slate-400 group-hover:text-purple-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
            </div>

            {file ? (
              <div className="text-center">
                <p className="text-xl font-medium text-purple-300">{file.name}</p>
                <p className="text-sm text-slate-500 mt-2">{(file.size / 1024).toFixed(2)} KB</p>
                <p className="text-xs text-slate-400 mt-4 underline decoration-slate-600 underline-offset-4">Click or drag to replace</p>
              </div>
            ) : (
              <div className="text-center">
                <p className="text-xl font-medium text-slate-300 mb-2">Drag & Drop your SRT file</p>
                <p className="text-sm text-slate-500">or click to browse from your computer</p>
              </div>
            )}
          </div>

          {/* Progress & Error Area */}
          {error && (
            <div className="mt-6 p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-start">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <p>{error}</p>
            </div>
          )}

          {(translating || progress > 0) && !error && (
            <div className="mt-8">
              <div className="flex justify-between text-sm mb-2 text-slate-400">
                <span>{translating ? (timeRemaining ? `Translating... (${timeRemaining})` : 'Translating to Sinhala...') : 'Translation Complete'}</span>
                <span className="font-mono">{progress}%</span>
              </div>
              <div className="w-full bg-slate-800 rounded-full h-3 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-purple-500 to-pink-500 h-3 rounded-full transition-all duration-300 ease-out"
                  style={{ width: progress + '%' }}
                ></div>
              </div>
            </div>
          )}

          {/* Action Buttons */}
          <div className="mt-8 flex gap-4">
            {!translatedSrtContent ? (
              <button
                onClick={handleTranslate}
                disabled={!file || translating}
                className="flex-1 py-4 px-6 rounded-xl font-semibold text-white bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 focus:outline-none focus:ring-2 focus:ring-purple-500/50 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-300 shadow-lg shadow-purple-900/20 active:scale-[0.98]"
              >
                {translating ? (
                  <span className="flex items-center justify-center">
                    <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                    </svg>
                    Processing...
                  </span>
                ) : (
                  "Start Translation"
                )}
              </button>
            ) : (
              <button
                onClick={handleDownload}
                className="flex-1 py-4 px-6 rounded-xl font-semibold text-slate-900 bg-gradient-to-r from-emerald-400 to-teal-400 hover:from-emerald-300 hover:to-teal-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 transition-all duration-300 shadow-lg shadow-emerald-900/20 active:scale-[0.98] flex items-center justify-center"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download Sinhala SRT
              </button>
            )}
          </div>
        </div>
      </div>
    </main >
  );
}
