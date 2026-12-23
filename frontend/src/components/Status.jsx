import React, { useEffect, useState } from 'react';

export const Loading = () => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="status">
      <p className={slow ? 'notice' : 'sr-only'}>
        {slow ? 'Waking the server up. The first visit can take up to a minute.' : 'Loading matches'}
      </p>
      {[0, 1, 2].map((i) => <div key={i} className="skeleton" aria-hidden="true" />)}
    </div>
  );
};

export const Failed = ({ what, onRetry }) => (
  <div className="notice" role="alert">
    <p>Could not load {what}.</p>
    <button type="button" className="button" onClick={onRetry}>Try again</button>
  </div>
);
