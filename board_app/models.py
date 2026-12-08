from django.db import models
from django.contrib.auth.models import User


def default_board_data():
    return {
        "elements": [
            {
                "id": "el_welcome_1",
                "type": "sticky",
                "x": 2080,
                "y": 2060,
                "w": 220,
                "h": 200,
                "color": "#6b1426",
                "title": "Ідея проєкту",
                "text": "Ласкаво просимо до Sairi-project! Двічі клікни на картку, щоб змінити текст."
            },
            {
                "id": "el_welcome_2",
                "type": "card",
                "x": 2400,
                "y": 2080,
                "w": 260,
                "h": 170,
                "color": "#26262b",
                "title": "Етап розробки",
                "text": "Перетягуй елементи мишкою, змінюй розмір за правий нижній кут або з'єднуй стрілками."
            }
        ],
        "connections": [
            {
                "id": "conn_1",
                "from": "el_welcome_1",
                "to": "el_welcome_2"
            }
        ],
        "strokes": []
    }


class Profile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile', verbose_name='Користувач')
    avatar = models.ImageField('Аватар', upload_to='avatars/', blank=True, null=True)
    full_name = models.CharField('ПІБ / Ім’я', max_length=150, blank=True)
    role = models.CharField('Посада / Спеціалізація', max_length=120, default='Розробник / Дизайнер')
    organization = models.CharField('Організація / ВНЗ', max_length=150, blank=True)
    location = models.CharField('Місто', max_length=100, blank=True)
    skills = models.CharField('Навички (через кому)', max_length=250, default='Python, Django, UI/UX')
    github_url = models.URLField('Посилання на GitHub', blank=True)
    bio = models.TextField('Про себе', blank=True)
    updated_at = models.DateTimeField('Оновлено', auto_now=True)

    class Meta:
        verbose_name = 'Профіль користувача'
        verbose_name_plural = 'Профілі користувачів'

    def __str__(self):
        return f'Профіль: {self.user.username}'

    def get_skills_list(self):
        return [s.strip() for s in self.skills.split(',') if s.strip()]


class Board(models.Model):
    GRID_CHOICES = [
        ('dots', 'Точкова сітка (Miro)'),
        ('grid', 'Квадратна сітка'),
        ('plain', 'Чисте полотно'),
    ]

    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name='boards', verbose_name='Власник')
    title = models.CharField('Назва дошки', max_length=200)
    description = models.TextField('Опис дошки', blank=True)
    grid_style = models.CharField('Тип сітки', max_length=20, choices=GRID_CHOICES, default='dots')
    canvas_data = models.JSONField('Дані полотна', default=default_board_data)
    elements_count = models.PositiveIntegerField('Кількість елементів', default=2)
    created_at = models.DateTimeField('Створено', auto_now_add=True)
    updated_at = models.DateTimeField('Змінено', auto_now=True)

    class Meta:
        ordering = ['-updated_at']
        verbose_name = 'Інтерактивна дошка'
        verbose_name_plural = 'Інтерактивні дошки'

    def __str__(self):
        return f'{self.title} ({self.owner.username})'