# How Finder shows the disk image: read by dmgbuild, which scripts/package-mac.sh runs.
# The icons stand on the page background.tiff draws, under its heading.
app = defines["app"]  # noqa: F821

files = [app]
symlinks = {"Applications": "/Applications"}
format = "UDZO"
filesystem = "HFS+"

background = defines["background"]  # noqa: F821
window_rect = ((240, 180), (660, 440))
default_view = "icon-view"
show_toolbar = False
show_sidebar = False
show_status_bar = False
show_tab_view = False
show_pathbar = False

arrange_by = None
icon_size = 128
text_size = 13
icon_locations = {
    "Markyn.app": (140, 236),
    "Applications": (512, 236),
    # Out of sight for people who have Finder show hidden files.
    ".background.tiff": (140, 1200),
    ".DS_Store": (300, 1200),
    ".fseventsd": (460, 1200),
    ".Trashes": (620, 1200),
}
