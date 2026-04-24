import { useRef } from 'react';

interface Props {
  onEmailsParsed: (emails: string[]) => void;
}

export function FileUpload({ onEmailsParsed }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);

  function parseEmails(text: string): string[] {
    return text
      .split(/[\n,;\r\t]+/)
      .map(s => s.trim().toLowerCase())
      .filter(s => s.includes('@') && s.includes('.'));
  }

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      const text = ev.target?.result as string;
      onEmailsParsed(parseEmails(text));
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  function handlePaste(e: React.ChangeEvent<HTMLTextAreaElement>) {
    onEmailsParsed(parseEmails(e.target.value));
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Upload CSV / TXT</label>
        <div
          className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center cursor-pointer hover:border-indigo-400 transition-colors"
          onClick={() => fileRef.current?.click()}
        >
          <p className="text-gray-500 text-sm">
            Click to select a CSV or TXT file — one email per line
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt"
            className="hidden"
            onChange={handleFile}
          />
        </div>
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Or paste emails (one per line, comma or semicolon separated)
        </label>
        <textarea
          rows={5}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
          placeholder={'alice@example.com\nbob@example.com'}
          onChange={handlePaste}
        />
      </div>
    </div>
  );
}
