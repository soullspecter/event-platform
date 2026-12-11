import json
import os
import time

from gigachat import GigaChat
from gigachat.models import Chat, Messages, MessagesRole

from event_extraction.extraction.json_parser import parse_json_response


def ask_gigachat(prompt: str, markdown: str, schema: dict, max_retries: int = 5) -> dict:
    credentials = os.getenv("GIGACHAT_CREDENTIALS", "").strip()
    if not credentials:
        raise RuntimeError("Не задан GIGACHAT_CREDENTIALS в .env")

    model_name = os.getenv("GIGACHAT_MODEL", "GigaChat-3-Ultra")
    base_url = os.getenv("GIGACHAT_BASE_URL", "https://api.giga.chat/v1")
    timeout = int(os.getenv("GIGACHAT_TIMEOUT", "240"))
    max_tokens = int(os.getenv("GIGACHAT_MAX_TOKENS", "4096"))
    temperature = float(os.getenv("GIGACHAT_TEMPERATURE", "0"))

    last_content = None

    for attempt in range(1, max_retries + 1):
        nonce = (
            f"\n\n<!-- request_id: "
            f"{int(time.time() * 1000)}-{os.urandom(4).hex()} -->"
        )

        try:
            with GigaChat(
                credentials=credentials,
                verify_ssl_certs=False,
                model=model_name,
                base_url=base_url,
                timeout=timeout,
            ) as giga:
                response = giga.chat(
                    Chat(
                        model=model_name,
                        messages=[
                            Messages(
                                role=MessagesRole.SYSTEM,
                                content=prompt,
                            ),
                            Messages(
                                role=MessagesRole.USER,
                                content=markdown + nonce,
                            ),
                        ],
                        max_tokens=max_tokens,
                        temperature=temperature,
                        response_format={
                            "type": "json_schema",
                            "schema": schema,
                            "strict": True,
                        },
                    )
                )

            content = response.choices[0].message.content
            last_content = content

            try:
                return parse_json_response(content)
            except (ValueError, json.JSONDecodeError) as e:
                print(f"[attempt {attempt}] Невалидный JSON: {e}")

                if attempt == max_retries:
                    raise ValueError(
                        f"Модель вернула невалидный JSON после "
                        f"{max_retries} попыток.\n"
                        f"Фрагмент ответа:\n{(last_content or '')[:2000]}"
                    ) from e

                time.sleep(2)
                continue

        except (ValueError, json.JSONDecodeError):
            raise

        except Exception as e:
            if attempt == max_retries:
                raise

            print(f"[attempt {attempt}] Ошибка запроса: {e}")
            time.sleep(2)