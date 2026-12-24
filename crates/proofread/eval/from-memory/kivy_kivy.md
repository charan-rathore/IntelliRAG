# How does Kivy's event loop and clock work?

The loop is `EventLoopBase` in `kivy/base.py`; `runTouchApp()` starts it and `stopTouchApp()` ends it. Each frame it calls `idle()`, which ticks the clock, dispatches input with `dispatch_input()`, and draws.

The clock is in `kivy/clock.py`, with the fast parts in `kivy/_clock.pyx`. You schedule with `Clock.schedule_once()` and `Clock.schedule_interval()`, or make a reusable event with `Clock.create_trigger()`. The kind of clock is set by `kivy_clock` in the config: `default`, `interrupt`, `free_all` or `free_only`. Late events are limited by `max_iteration`.

Properties are in `kivy/properties.pyx` and events in `kivy/_event.pyx`, in `EventDispatcher`. Thread-safe calls use the `@mainthread` decorator. Frame pacing is handled by `FrameLimiter` in `kivy/core/window/__init__.py`.

Tests are in `kivy/tests/test_clock.py`. Run them with `make test`.
