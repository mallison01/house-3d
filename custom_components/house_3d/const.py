"""Constants for House 3D."""

DOMAIN = "house_3d"
STORE_VERSION = 1
STORE_KEY = DOMAIN
PANEL_URL = "house-3d"
ADMIN_PANEL_URL = "house-3d-admin"
STATIC_APP = "/house_3d/app"          # the dashboard files (a copy of ../dashboard made by package.py)
STATIC_PANEL = "/house_3d/panel.js"
EVENT_ACK = "house_3d_ack"            # sent when someone acknowledges or snoozes an alert, so every screen follows
EVENT_ALERT = "house_3d_alert"        # fired by the house_3d.alert service; the panel turns it into a banner or pop-up
FILE_NAMES = ("layout.json", "devices.json")   # what the dashboard saves in Home Assistant storage
STATIC_MEDIA = "/house_3d/media"       # pictures the owner uploaded (Add Your Model); lives in <config>/house_3d_media
MEDIA_DIR = "house_3d_media"
MEDIA_TYPES = (".png", ".webp", ".jpg", ".jpeg", ".glb")
MEDIA_MAX_BYTES = 80_000_000
PICTURES_DIR = "house_3d_pictures"       # the owner's own plan pictures and renders; served in place of the bundled ones, kept through updates, included in backups
VIDEO_URL = "/api/house_3d/video"      # live camera video relayed from go2rtc (video.py)
DEFAULT_VIDEO_SERVER = "http://127.0.0.1:1984"   # where go2rtc listens when it runs on the Home Assistant machine; Setup can change it
BACKUP_DIR = "house_3d_backups"          # zips made by Setup > Backup and Restore, once a day and before an update
BACKUP_KEEP = 10                        # automatic backups kept (hand-made ones are never removed); Setup can change it
