# Hardware for TECLER tills

TECLER runs in the browser, so it works on hardware the device's own system already supports. There are no TECLER drivers to install.

## Devices

| Device | Works | Notes |
| --- | --- | --- |
| Windows or Linux laptop, desktop or mini PC | Yes | Chrome or Edge. Best for a counter with a USB printer and cash drawer. |
| Mac | Yes | Chrome. The camera can read barcodes too. |
| Android tablet or phone | Yes | Chrome. The camera reads barcodes. Printing needs a print-service app for the printer (below). |
| Android POS terminal with a built-in printer (Sunmi and similar) | Sells and scans | Printing works only if the terminal offers Android printing to its own printer; test the model first. A native wrapper for these terminals is planned. |
| iPhone or iPad | Sells | Safari can't read barcodes with the camera yet; use a Bluetooth scanner. AirPrint printers work. |

## Barcode scanners

- **USB or Bluetooth scanners** that act as a keyboard (HID mode, the factory default on most) and send Enter after the code. Plug it in, open the till and scan. Nothing to set up. 1D models read product barcodes; 2D models also read QR codes and screens.
- **Phone or tablet camera:** the till's **Camera** button, in Chrome on Android, ChromeOS or Mac. It reads EAN-13, EAN-8, UPC, Code 128, Code 39, ITF and QR, and adds each item as it's read. Good for a second till or a stock clerk; a handheld scanner is faster at a busy counter.
- The same scanner works in the back office: scan into the barcode box when adding a product.

## Receipt printers

TECLER prints through the device's print system, so any printer the device can print to works.

- **USB thermal printers, 80mm or 58mm** (Epson TM-T20 and TM-T82, Xprinter XP-80 and XP-58 series, and similar): install the maker's driver, set the paper size in the driver, and choose 80mm or 58mm in the till's settings.
- **Network (Ethernet or Wi-Fi) thermal printers:** add them as a printer in Windows or macOS, then as above.
- **Bluetooth thermal printers with Android:** Android prints through print-service apps. Install one that supports ESC/POS thermal printers (RawBT is one widely used option), pair the printer, and pick it in Chrome's print window. Test with the exact printer before buying in bulk.
- **Ordinary A4 printers** print invoices, delivery notes, LPOs, GRNs and statements from the back office.

To skip the print window on a counter PC, start Chrome with `--kiosk-printing` ([deploy.md](deploy.md)).

## Cash drawers

Cash drawers plug into the receipt printer (RJ11 cable) and open when the printer sends a pulse. In the printer driver on Windows (for example Epson's or Xprinter's), turn on the setting that opens the cash drawer when a document prints. The drawer then opens with every receipt. TECLER can't open the drawer without printing yet.

## Suggested starter kit for one counter

- A laptop or mini PC with Windows, or an Android tablet
- A USB 1D or 2D barcode scanner
- An 80mm USB thermal receipt printer with a driver for your system
- A cash drawer that connects to that printer
- The shop's M-Pesa till number, plus a phone for the M-Pesa confirmation SMS

## Not supported yet

- Weighing scales and price-computing scales
- Customer-facing displays
- Opening the cash drawer without a receipt
- Printing straight to a printer with no driver or print service (raw ESC/POS over USB or Bluetooth from the browser)
- Barcode label printing for products without a barcode
