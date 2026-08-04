import React, { createContext, useContext, useMemo, useState } from 'react';
import { computeScore } from '../data/chapronScore';

const ScreeningContext = createContext(null);

export function ScreeningProvider({ children }) {
  const [answers, setAnswers] = useState({});
  const [age, setAge] = useState('');
  const [result, setResult] = useState(null);

  const value = useMemo(
    () => ({
      answers,
      age,
      result,
      setAnswer: (id, optionValue) =>
        setAnswers((prev) => ({ ...prev, [id]: optionValue })),
      setAge,
      submit: () => {
        const r = computeScore(answers);
        setResult(r);
        return r;
      },
      reset: () => {
        setAnswers({});
        setAge('');
        setResult(null);
      },
    }),
    [answers, age, result]
  );

  return <ScreeningContext.Provider value={value}>{children}</ScreeningContext.Provider>;
}

export function useScreening() {
  const ctx = useContext(ScreeningContext);
  if (!ctx) throw new Error('useScreening must be used within ScreeningProvider');
  return ctx;
}
