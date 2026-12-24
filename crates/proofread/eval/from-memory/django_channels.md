# How do consumers and channel layers fit together in Channels?

A consumer is an ASGI application. `AsyncConsumer` in `channels/consumer.py` receives events and calls `dispatch()`, which looks up the method with `get_handler_name()`. WebSocket versions are in `channels/generic/websocket.py`: `WebsocketConsumer`, `AsyncJsonWebsocketConsumer`.

Layers are loaded by `ChannelLayerManager` in `channels/layers.py` from the `CHANNEL_LAYERS` setting; `get_channel_layer()` returns the default. For tests there's `InMemoryChannelLayer`, with `group_add()`, `group_send()` and `group_discard()`. Redis support is a separate package.

Routing is `ProtocolTypeRouter` and `URLRouter` in `channels/routing.py`. Auth comes from `AuthMiddlewareStack` in `channels/auth.py`, and origin checks from `AllowedHostsOriginValidator` in `channels/security/websocket.py`. Database calls go through `database_sync_to_async` in `channels/db.py`. Rate limits are set with `CONSUMER_RATE_LIMIT`.

Test with `WebsocketCommunicator` from `channels/testing/websocket.py`.
