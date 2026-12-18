{
 "patcher": {
  "fileversion": 1,
  "appversion": {
   "major": 8,
   "minor": 5,
   "revision": 3,
   "architecture": "x64",
   "modernui": 1
  },
  "classnamespace": "box",
  "rect": [
   120.0,
   180.0,
   720.0,
   410.0
  ],
  "bglocked": 0,
  "openinpresentation": 0,
  "default_fontsize": 12.0,
  "default_fontface": 0,
  "default_fontname": "Arial",
  "gridonopen": 1,
  "gridsize": [
   15.0,
   15.0
  ],
  "gridsnaponopen": 1,
  "objectsnaponopen": 1,
  "statusbarvisible": 2,
  "toolbarvisible": 1,
  "lefttoolbarpinned": 0,
  "toptoolbarpinned": 0,
  "righttoolbarpinned": 0,
  "bottomtoolbarpinned": 0,
  "toolbars_unpinned_last_save": 0,
  "tallnewobj": 0,
  "boxanimatetime": 200,
  "enablehscroll": 1,
  "enablevscroll": 1,
  "devicewidth": 0.0,
  "description": "SADISS Max controller",
  "digest": "",
  "tags": "",
  "style": "",
  "subpatcher_template": "",
  "assistshowspatchername": 0,
  "boxes": [
   {
    "box": {
     "id": "obj-title",
     "maxclass": "comment",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      24,
      20,
      560,
      20
     ],
     "text": "SADISS Max controller. Copy config.example.json to config.json first."
    }
   },
   {
    "box": {
     "id": "obj-install",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      24,
      56,
      120,
      22
     ],
     "text": "script npm install"
    }
   },
   {
    "box": {
     "id": "obj-startscript",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      160,
      56,
      90,
      22
     ],
     "text": "script start"
    }
   },
   {
    "box": {
     "id": "obj-stopscript",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      266,
      56,
      84,
      22
     ],
     "text": "script stop"
    }
   },
   {
    "box": {
     "id": "obj-refresh",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      366,
      56,
      78,
      22
     ],
     "text": "getTracks"
    }
   },
   {
    "box": {
     "id": "obj-script",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      24,
      96,
      280,
      22
     ],
     "text": "node.script sadiss.js @watch 1 @autostart 1"
    }
   },
   {
    "box": {
     "id": "obj-route",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 12,
     "outlettype": [
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      "",
      ""
     ],
     "patching_rect": [
      24,
      140,
      520,
      22
     ],
     "text": "route status error performance selected tracklist trackdetails playing stopped tracktime trackstart trackstop"
    }
   },
   {
    "box": {
     "id": "obj-print-status",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      24,
      186,
      88,
      22
     ],
     "text": "print status"
    }
   },
   {
    "box": {
     "id": "obj-print-error",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      130,
      186,
      80,
      22
     ],
     "text": "print error"
    }
   },
   {
    "box": {
     "id": "obj-print-performance",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      230,
      186,
      130,
      22
     ],
     "text": "print performance"
    }
   },
   {
    "box": {
     "id": "obj-track-label",
     "maxclass": "comment",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      24,
      222,
      60,
      17
     ],
     "text": "tracks"
    }
   },
   {
    "box": {
     "id": "obj-umenu",
     "maxclass": "umenu",
     "numinlets": 1,
     "numoutlets": 3,
     "outlettype": [
      "int",
      "",
      ""
     ],
     "patching_rect": [
      24,
      242,
      240,
      22
     ],
     "text": ""
    }
   },
   {
    "box": {
     "id": "obj-select-msg",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      280,
      242,
      100,
      22
     ],
     "text": "selectTrack $1"
    }
   },
   {
    "box": {
     "id": "obj-selected",
     "maxclass": "number",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      400,
      242,
      50,
      22
     ],
     "text": ""
    }
   },
   {
    "box": {
     "id": "obj-selected-set",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      466,
      242,
      60,
      22
     ],
     "text": "set $1"
    }
   },
   {
    "box": {
     "id": "obj-print-details",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      24,
      282,
      120,
      22
     ],
     "text": "print trackdetails"
    }
   },
   {
    "box": {
     "id": "obj-playing",
     "maxclass": "number",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      160,
      282,
      50,
      22
     ],
     "text": ""
    }
   },
   {
    "box": {
     "id": "obj-print-playing",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      220,
      282,
      90,
      22
     ],
     "text": "print playing"
    }
   },
   {
    "box": {
     "id": "obj-stopped",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      320,
      282,
      84,
      22
     ],
     "text": "print stopped"
    }
   },
   {
    "box": {
     "id": "obj-start",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      24,
      326,
      76,
      22
     ],
     "text": "startTrack"
    }
   },
   {
    "box": {
     "id": "obj-stop",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      112,
      326,
      72,
      22
     ],
     "text": "stopTrack"
    }
   },
   {
    "box": {
     "id": "obj-tracktime",
     "maxclass": "number",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      204,
      326,
      100,
      22
     ],
     "text": ""
    }
   },
   {
    "box": {
     "id": "obj-send-tracktime",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      318,
      326,
      90,
      22
     ],
     "text": "s tracktime"
    }
   },
   {
    "box": {
     "id": "obj-print-start",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      422,
      326,
      104,
      22
     ],
     "text": "print trackstart"
    }
   },
   {
    "box": {
     "id": "obj-print-stop",
     "maxclass": "newobj",
     "numinlets": 1,
     "numoutlets": 0,
     "outlettype": [],
     "patching_rect": [
      536,
      326,
      104,
      22
     ],
     "text": "print trackstop"
    }
   },
   {
    "box": {
     "id": "obj-details",
     "maxclass": "message",
     "numinlets": 1,
     "numoutlets": 1,
     "outlettype": [
      ""
     ],
     "patching_rect": [
      24,
      366,
      520,
      22
     ],
     "text": ""
    }
   }
  ],
  "lines": [
   {
    "patchline": {
     "source": [
      "obj-install",
      0
     ],
     "destination": [
      "obj-script",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-startscript",
      0
     ],
     "destination": [
      "obj-script",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-stopscript",
      0
     ],
     "destination": [
      "obj-script",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-refresh",
      0
     ],
     "destination": [
      "obj-script",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-select-msg",
      0
     ],
     "destination": [
      "obj-script",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-start",
      0
     ],
     "destination": [
      "obj-script",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-stop",
      0
     ],
     "destination": [
      "obj-script",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-script",
      0
     ],
     "destination": [
      "obj-route",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      0
     ],
     "destination": [
      "obj-print-status",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      1
     ],
     "destination": [
      "obj-print-error",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      2
     ],
     "destination": [
      "obj-print-performance",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      3
     ],
     "destination": [
      "obj-selected",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      3
     ],
     "destination": [
      "obj-selected-set",
      0
     ],
     "order": 1
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      4
     ],
     "destination": [
      "obj-umenu",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      5
     ],
     "destination": [
      "obj-print-details",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      6
     ],
     "destination": [
      "obj-playing",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      6
     ],
     "destination": [
      "obj-print-playing",
      0
     ],
     "order": 1
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      7
     ],
     "destination": [
      "obj-stopped",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      8
     ],
     "destination": [
      "obj-tracktime",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      8
     ],
     "destination": [
      "obj-send-tracktime",
      0
     ],
     "order": 1
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      9
     ],
     "destination": [
      "obj-print-start",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      10
     ],
     "destination": [
      "obj-print-stop",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-umenu",
      0
     ],
     "destination": [
      "obj-select-msg",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-selected-set",
      0
     ],
     "destination": [
      "obj-umenu",
      0
     ]
    }
   },
   {
    "patchline": {
     "source": [
      "obj-route",
      5
     ],
     "destination": [
      "obj-details",
      0
     ]
    }
   }
  ]
 }
}