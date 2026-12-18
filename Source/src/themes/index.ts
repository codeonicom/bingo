// The themes' drawings, and the one place that says which is in use. Board, Word, Tool and the other screens that
// draw a board, a word or a pen ask useDrawing(). A game, and each picture of one, is inside a Themed (Themed.tsx),
// which says which theme it is drawn in; anything drawn outside one is the site's own, which draws as Paper does.
import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { SeatOutcome } from '../../shared/history';
import type { Theme } from '../look';
import { chalk } from './chalk';
import { hall } from './hall';
import { paper } from './paper';

/**
 * What a theme draws. Everything is in a square of 100 units for each square of a board, and takes its colours from the
 * page's variables, so a theme's colours are set in themes.css and not here.
 */
export interface Drawing {
  /** The rules of a board that is n squares across. */
  grid(n: number): ReactNode;
  /** What a call leaves in the square centred on x, y: a cross for you, a loop for them on Paper. */
  mark(mine: boolean, x: number, y: number, seed: number): ReactNode;
  /** A ring round the square centred on x, y: the number that was all you needed. */
  ring(x: number, y: number): ReactNode;
  /** A firework in a box from -100 to 100. Each part carries its own delay. */
  burst(mine: boolean, seed: number): ReactNode;
  /** What finishes a line, between the middles of its end squares. */
  line(x1: number, y1: number, x2: number, y2: number, seed: number): ReactNode;
  /** A letter of the word, in a box 60 wide and 80 high. */
  letter(letter: string): ReactNode;
  /** What crosses a letter out. */
  strike(mine: boolean, index: number): ReactNode;
  /** What a player holds, its point at 0, 0 and the rest above it. */
  tool(mine: boolean): ReactNode;
  /** One finished game as a small mark in a box 30 high, `left` from the start of the row; Paper's hand-drawn, any other theme's are its own marks made small. */
  tally?(outcome: SeatOutcome, index: number, left: number): ReactNode;
  /** What each player's mark is called, for a screen reader. */
  names: { mine: string; theirs: string };
  /** How far the two marks on a square both players called are moved apart. */
  apart?: number;
  /** A letter of the word: its viewBox, where not Paper's. */
  room?: string;
  /** The strike goes behind the letter, not over it. */
  under?: boolean;
}

export const drawings: Record<Theme, Drawing> = { paper, chalk, hall };

const Scope = createContext<Theme | null>(null);

/** Says which theme everything inside is drawn in. Themed.tsx is what uses it. */
export const ThemeScope = Scope.Provider;

/** The drawing of the theme this is inside, or the site's own outside a game. */
export function useDrawing(): Drawing {
  return drawings[useContext(Scope) ?? 'paper'];
}
