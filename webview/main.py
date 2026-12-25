
import logging
import sys

import webview

from config import (
    LOG_DIR,
    LOG_FILE,
    WINDOW_HEIGHT,
    WINDOW_MIN_HEIGHT,
    WINDOW_MIN_WIDTH,
    WINDOW_TITLE,
    WINDOW_WIDTH,
)

from process_manager import ProcessManager


def configure_logging():
    LOG_DIR.mkdir(parents=True, exist_ok=True)

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(message)s",
        handlers=[
            logging.FileHandler(LOG_FILE),
            logging.StreamHandler(sys.stdout),
        ],
        force=True,
    )


def main():
    configure_logging()

    logger = logging.getLogger(__name__)
    manager = ProcessManager()

    logger.info("Starting Ubuntu Control Panel desktop application.")

    try:
        # Start FastAPI and the built dashboard.
        manager.start_services()

        logger.info("Opening desktop window.")

        # Create the application window.
        webview.create_window(
            title=WINDOW_TITLE,
            url=manager.url,
            width=WINDOW_WIDTH,
            height=WINDOW_HEIGHT,
            min_size=(
                WINDOW_MIN_WIDTH,
                WINDOW_MIN_HEIGHT,
            ),
            background_color="#f5f7fb",
        )

        # Launch GTK desktop window.
        webview.start(
            gui="gtk",
            debug=False,
        )

        logger.info("Desktop window closed.")

    except KeyboardInterrupt:
        logger.info("Application interrupted.")

    except Exception:
        logger.exception("Desktop application startup failed.")
        sys.exit(1)

    finally:
        manager.stop_services()
        logger.info("Ubuntu Control Panel stopped.")


if __name__ == "__main__":
    main()
