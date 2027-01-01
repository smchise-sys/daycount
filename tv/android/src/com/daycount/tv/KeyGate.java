package com.daycount.tv;

/** Decides which remote-control presses reach the page. A held key repeats faster than a TV can change
 *  channels; anything queued would keep running after the key is released, so extra repeats are dropped. */
final class KeyGate {
    static final long EVERY = 120;  // ms between steps while a key is held
    static final long STALE = 250;  // a repeat older than this was waiting in a queue
    static final int MAX_WAITING = 3; // some remotes send a held key as many quick presses

    private int waiting;  // sent to the page, not finished yet
    private long last;

    static boolean moves(String action) {
        switch (action) {
            case "up": case "down": case "left": case "right": case "chup": case "chdown": return true;
            default: return false;
        }
    }

    boolean accept(String action, boolean repeat, long pressedAt, long now) {
        boolean moves = moves(action);
        if (repeat && (!moves || waiting > 0 || now - pressedAt > STALE || now - last < EVERY)) return false;
        if (moves && waiting >= MAX_WAITING) return false;
        last = now;
        return true;
    }

    void sent() { waiting++; }

    void done() { waiting--; }
}
