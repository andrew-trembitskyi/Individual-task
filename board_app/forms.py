from django import forms
from django.contrib.auth.forms import UserCreationForm
from django.contrib.auth.models import User
from .models import Profile, Board


class RegisterForm(UserCreationForm):
    email = forms.EmailField(required=True, label='Електронна пошта')
    full_name = forms.CharField(max_length=150, required=True, label='Ім’я та прізвище')

    class Meta:
        model = User
        fields = ('username', 'full_name', 'email')

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in self.fields.values():
            field.widget.attrs.update({'class': 'form-control sairi-input'})


class ProfileUpdateForm(forms.ModelForm):
    class Meta:
        model = Profile
        fields = ['avatar', 'full_name', 'role', 'organization', 'location', 'skills', 'github_url', 'bio']
        widgets = {
            'bio': forms.Textarea(attrs={'rows': 3}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for name, field in self.fields.items():
            if name != 'avatar':
                field.widget.attrs.update({'class': 'form-control sairi-input'})
            else:
                field.widget.attrs.update({'class': 'form-control sairi-input'})


class BoardCreateForm(forms.ModelForm):
    class Meta:
        model = Board
        fields = ['title', 'description', 'grid_style']
        widgets = {
            'description': forms.Textarea(attrs={'rows': 2, 'placeholder': 'Короткий опис мети дошки...'}),
            'title': forms.TextInput(attrs={'placeholder': 'Наприклад: Архітектура проєкту або Конспект'}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        for field in self.fields.values():
            field.widget.attrs.update({'class': 'form-control sairi-input'})