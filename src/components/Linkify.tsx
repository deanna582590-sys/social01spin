import React from 'react';

// Turns URLs in chat text into clickable links (open in a new tab).
const URL_RE = /((?:https?:\/\/|www\.)[^\s<]+)/gi;
const TRAILING = /[.,!?;:)\]}'"]+$/;

export default function Linkify({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return <React.Fragment key={i}>{part}</React.Fragment>;
        const trail = part.match(TRAILING)?.[0] ?? '';
        const url = trail ? part.slice(0, -trail.length) : part;
        const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
        return (
          <React.Fragment key={i}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={(e) => e.stopPropagation()}
              className="underline underline-offset-2 font-semibold break-all cursor-pointer hover:opacity-80"
            >
              {url}
            </a>
            {trail}
          </React.Fragment>
        );
      })}
    </>
  );
}
